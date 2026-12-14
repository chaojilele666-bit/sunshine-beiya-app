const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');
const { Client } = require('pg');

const endpoint = process.env.MINI_TEST_DATABASE_URL;

test('local PostgreSQL and HTTP mini program acceptance', {
  skip: endpoint ? false : 'set MINI_TEST_DATABASE_URL for a temporary local database'
}, async (t) => {
  const target = new URL(endpoint);
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname) && !target.search);
  assert.notEqual(process.env.NODE_ENV, 'production');
  const admin = new Client({ connectionString: target.toString() });
  const name = 'mini_test_' + randomBytes(8).toString('hex');
  await admin.connect();
  try {
    await admin.query(`CREATE DATABASE ${name}`);
  } catch (error) {
    await admin.end();
    throw error;
  }
  target.pathname = '/' + name;
  process.env.DATABASE_URL = target.toString();
  process.env.WECHAT_MINIPROGRAM_APPID = '';
  process.env.WECHAT_MINIPROGRAM_SECRET = '';
  process.env.NOTIFICATION_SCHEDULER_ENABLED = 'false';
  process.env.MINI_CERT_UPLOAD_ENABLED = 'false';
  process.env.PUBLIC_ORIGIN = 'https://api.example.org';
  const db = require('../db');
  const server = require('../server');
  const auth = require('../repositories/authRepository');
  const catalog = require('../repositories/backstageRepository');
  t.after(async () => {
    try {
      if (server.listening) await new Promise((resolve) => server.close(resolve));
      await db.closePool();
      await admin.query(`DROP DATABASE ${name}`);
    } finally {
      await admin.end();
    }
  });
  const folder = path.resolve(__dirname, '../../database/init');
  const migrations = fs.readdirSync(folder).filter((p) => p.endsWith('.sql')).sort();
  for (const file of migrations) await db.query(fs.readFileSync(path.join(folder, file), 'utf8'));
  await db.query(fs.readFileSync(path.join(folder, migrations.find((f) => f.startsWith('V019'))), 'utf8'));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/`;
  async function api(route, expected, session, body, headers = {}) {
    const res = await fetch(base + route, {
      method: body ? 'POST' : 'GET',
      headers: { 'content-type': 'application/json', ...(session && { authorization: `Bearer ${session.token}` }), ...headers },
      body: body && JSON.stringify(body)
    });
    const payload = await res.json();
    assert.equal(res.status, expected, route + ' returned ' + res.status);
    return payload;
  }
  async function account(role) {
    return db.transaction(async (client) => {
      const result = await client.query(
        'INSERT INTO user_accounts(username, password_hash, role) VALUES ($1,$2,$3) RETURNING id',
        [randomUUID(), randomUUID(), role]);
      return auth.issueSession(client, result.rows[0].id, { method: 'test', source: 'isolated' });
    });
  }
  await t.test('the server-only owner bootstrap is single-use and supports staff login', async () => {
    const { spawnSync } = require('node:child_process');
    const source = fs.readFileSync(path.resolve(__dirname, '../../deploy/first-owner.js'), 'utf8');
    const phone = '13900000109';
    const password = 'A1-' + randomUUID();
    const run = (value) => spawnSync(process.execPath, ['-e', source], {
      cwd: path.join(__dirname, '..'), encoding: 'utf8', input: JSON.stringify({ phone, password: value })
    });
    assert.notEqual(run('weak').status, 0);
    const first = run(password);
    assert.equal(first.status, 0);
    assert.ok(!(first.stdout + first.stderr).includes(password));
    assert.notEqual(run(password).status, 0);
    const owner = await api('auth/login', 200, null, { identifier: phone, password });
    assert.equal(owner.user.role, 'boss');
    assert.equal((await api('auth/me', 200, owner)).canUseBackstage, true);
    await api('auth/logout', 200, owner, {});
  });
  const customer = await account('customer');
  const other = await account('customer');
  const worker = await account('ayi');
  const secondWorker = await account('ayi');
  const boss = await account('boss');
  const profile = { name: '张某某', phone: '13900000101', serviceType: '育儿嫂', age: '44', experience: '0', skills: '辅食、保洁' };
  const contact = { customerName: '测试客户', phone: '13900000102', address: '东城区测试路私密地址', city: '北京' };
  const job = { ...contact, serviceType: '育儿嫂', startTime: '下周', familyInfo: '仅限本人', note: '内部备注' };
  const post = 'miniprogram/';
  let ayi, demand;
  await t.test('unconfigured WeChat fails explicitly, staff CRUD stays restricted', async () => {
    const failure = await api('auth/wechat-login', 503, null, { code: 'isolated' });
    assert.equal(failure.code, 'WECHAT_NOT_CONFIGURED');
    await api('appointments', 403, customer, contact);
    await api('ayis', 403, worker, profile);
    await api('applications', 403, worker, {});
    await api(post + 'me', 401);
    await api(post + 'demands', 401, null, job);
    await api(post + 'demands', 403, worker, job);
    await api(post + 'appointments', 403, worker, contact);
    await api(post + 'ayi-profile', 403, customer, profile);
    await api(post + 'applications', 403, customer, {});
    await api(post + 'demands', 400, customer, { ...job, phone: '12' });
  });
  await t.test('profile binds by account, edits stay pending and cannot change review fields', async () => {
    ayi = await api(post + 'ayi-profile', 200, worker, { ...profile, status: '已认证', featured: true });
    assert.equal(ayi.status, '待审核');
    const saved = await api(post + 'ayi-profile', 200, worker, { ...profile, experience: '4' });
    assert.equal(saved.id, ayi.id);
    assert.equal(saved.experience, 4);
    assert.deepEqual(saved.skills, ['辅食', '保洁']);
    await api(post + 'ayi-profile', 409, secondWorker, profile);
    assert.equal((await api(post + 'me', 200, secondWorker)).profile, null);
    await api(post + 'appointments', 409, customer, { ...contact, date: '周日', ayiId: ayi.id });
    await db.query("UPDATE ayis SET status='已认证', id_card_image='fixture', health_cert_image='fixture' WHERE id=$1", [ayi.id]);
  });
  await t.test('demand history and recommendations are scoped to the creating customer', async () => {
    demand = await api(post + 'demands', 201, customer, job);
    const route = post + 'demands/' + demand.demandId;
    const detail = await api(route, 200, customer);
    assert.equal(detail.demand.address, contact.address);
    assert.ok(!('followNote' in detail.demand));
    await api(route + '/matches', 200, customer);
    await api(route, 403, other, null, { 'X-Demand-Access-Token': demand.accessToken });
    await api(route, 403, null, null, { 'X-Demand-Access-Token': demand.accessToken });
    await api(route, 403, customer, null, { 'X-Demand-Access-Token': 'invalid' });
    assert.equal((await api(post + 'me', 200, other)).demands.length, 0);
    assert.equal((await api(post + 'me', 200, customer)).demands[0].id, demand.demandId);
  });
  await t.test('public catalog omits private fields and expands uploaded image URLs', async () => {
    await db.query("INSERT INTO stores(name, image) VALUES ('测试门店', '/uploads/stores/example.png')");
    const data = await api('miniprogram', 200);
    assert.equal(data.source, 'postgres');
    const card = data.ayis.find((a) => a.id === ayi.id);
    const item = data.demands.find((d) => d.id === demand.demandId);
    assert.equal(card.name, '张阿姨');
    for (const key of ['phone', 'idCardImage', 'healthCertImage', 'skillCertImage', 'currentOwnerAccountId']) assert.ok(!(key in card));
    for (const key of ['customerName', 'address', 'phone', 'familyInfo', 'followNote', 'consultant']) assert.ok(!(key in item));
    assert.equal(item.city, '北京东城区');
    assert.ok(data.stores.some((s) => s.image === 'https://api.example.org/uploads/stores/example.png'));
  });
  await t.test('a phone number typed in a public job field stays private', async () => {
    const row = await api(post + 'demands', 201, other, { ...job, startTime: '联系 ' + contact.phone, budget: '8000-10000/月' });
    const item = (await api('miniprogram', 200)).demands.find((d) => d.id === row.demandId);
    assert.equal(item.startTime, '请咨询顾问');
    assert.equal(item.budget, '8000-10000/月');
    assert.ok(!JSON.stringify(item).includes(contact.phone));
    assert.ok((await api(post + 'me', 200, other)).demands[0].startTime.includes(contact.phone));
    await db.query("UPDATE demands SET status='已匹配' WHERE id=$1", [row.demandId]);
  });
  await t.test('booking comes from the approved profile and persists for the owner and staff', async () => {
    const row = await api(post + 'appointments', 201, customer, {
      ...contact, date: '周日', ayiId: ayi.id, ayiName: '伪造', status: '已成交'
    });
    assert.equal(row.ayiName, profile.name);
    assert.equal(row.status, '待安排');
    assert.equal((await api(post + 'me', 200, customer)).appointments[0].id, row.id);
    assert.equal((await api(post + 'me', 200, other)).appointments.length, 0);
    assert.ok((await api('appointments', 200, boss)).some((a) => a.id === row.id));
  });
  await t.test('one application per job, no private address, no application to a closed job', async () => {
    const body = { demandId: demand.demandId, ayiPhone: 'invalid', budget: '伪造' };
    const saved = await api(post + 'applications', 201, worker, body);
    assert.equal(saved.customerAddress, '北京东城区');
    await api(post + 'applications', 409, worker, body);
    await api(post + 'applications', 409, secondWorker, body);
    const mine = await api(post + 'me', 200, worker);
    assert.equal(mine.applications.length, 1);
    assert.equal(mine.applications[0].customerAddress, '北京东城区');
    assert.ok(!('idCardImage' in mine.profile));
    const actual = (await api('applications', 200, boss)).find((a) => a.id === saved.id);
    assert.equal(actual.ayiPhone, profile.phone);
    await db.query("UPDATE demands SET status='已匹配' WHERE id=$1", [body.demandId]);
    assert.ok(!(await api('miniprogram', 200)).demands.some((d) => d.id === body.demandId));
    const closed = await api(post + 'applications', 409, worker, body);
    assert.match(closed.error, /停止接单/);
  });
  await t.test('certificates are opt-in, bound to the profile and excluded from public data and audit snapshots', async () => {
    const route = post + 'ayi-certificates';
    const sample = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
    await api(route, 403, worker, { skillCert: sample });
    process.env.MINI_CERT_UPLOAD_ENABLED = 'true';
    await api(route, 403, customer, { skillCert: sample });
    await api(route, 409, secondWorker, { skillCert: sample });
    await api(route, 400, worker, { idCard: 'wxfile://local' });
    await api(route, 400, worker, { profileId: ayi.id, skillCert: sample });
    const saved = await api(route, 200, worker, { skillCert: sample });
    assert.deepEqual(saved.received, ['skillCert']);
    assert.equal(saved.status, '待审核');
    assert.equal((await db.query('SELECT skill_cert_image FROM ayis WHERE id=$1', [ayi.id])).rows[0].skill_cert_image,
      'data:image/png;base64,' + sample);
    assert.equal((await api('miniprogram', 200)).ayis.some((a) => a.id === ayi.id), false);
    assert.ok(!JSON.stringify(await api(post + 'me', 200, worker)).includes(sample));
    await require('../repositories/resourceRepository').update('ayis', ayi.id, { status: '已认证' }, boss.user);
    const logs = await db.query("SELECT before_data, after_data FROM audit_logs WHERE resource_type='ayis'");
    assert.ok(!JSON.stringify(logs.rows).includes(sample));
    assert.ok(!JSON.stringify(await api('miniprogram', 200)).includes(sample));
    process.env.MINI_CERT_UPLOAD_ENABLED = 'false';
  });
  await t.test('simulated WeChat code exchange creates a stable identity without trusting a client role change', async (ctx) => {
    const { Readable } = require('node:stream');
    const { EventEmitter } = require('node:events');
    process.env.WECHAT_MINIPROGRAM_APPID = randomUUID();
    process.env.WECHAT_MINIPROGRAM_SECRET = randomUUID();
    const openid = randomUUID();
    ctx.mock.method(require('node:https'), 'get', (url, options, callback) => {
      assert.equal(new URL(url).pathname, '/sns/jscode2session');
      const req = new EventEmitter();
      process.nextTick(() => callback(Readable.from([JSON.stringify({ openid })])));
      return req;
    });
    const first = await api('auth/wechat-login', 200, null, { code: randomUUID(), role: 'customer' });
    const second = await api('auth/wechat-login', 200, null, { code: randomUUID(), role: 'ayi' });
    assert.equal(second.user.id, first.user.id);
    assert.equal(second.user.role, 'customer');
    assert.ok(!JSON.stringify(first).includes(openid));
    assert.equal((await api(post + 'me', 200, second)).demands.length, 0);
    process.env.WECHAT_MINIPROGRAM_APPID = '';
    process.env.WECHAT_MINIPROGRAM_SECRET = '';
  });
  await t.test('notifications, logout and session expiry work without a bound phone', async () => {
    assert.ok((await api('notifications/unread-count', 200, worker)).count >= 1);
    assert.ok((await api('notifications/unread-count', 200, customer)).count >= 2);
    assert.equal((await api('notifications/unread-count', 200, other)).count, 1);
    await api('auth/logout', 200, customer, {});
    await api(post + 'me', 401, customer);
  });
  await t.test('a database outage never exposes a sample or database details', async () => {
    const original = catalog.getMiniprogramData;
    try {
      catalog.getMiniprogramData = async () => { throw new Error('internal detail'); };
      const failure = await api('miniprogram', 503);
      assert.equal(failure.code, 'CATALOG_UNAVAILABLE');
      assert.ok(!JSON.stringify(failure).includes('internal detail') && !failure.ayis);
    } finally {
      catalog.getMiniprogramData = original;
    }
  });
});
