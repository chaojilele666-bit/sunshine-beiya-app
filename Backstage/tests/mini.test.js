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
    const phoneFailure=await api('auth/wechat-phone-login',503,null,{loginCode:'isolated',phoneCode:'isolated'});
    assert.equal(phoneFailure.code,'WECHAT_NOT_CONFIGURED');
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
  await t.test('company settings preserve fields and reject employee numbers and invalid logos', async () => {
    const put = (session, body) => fetch(base+'company-profile', {
      method:'PUT', headers:{authorization:'Bearer '+session.token,'content-type':'application/json'},
      body:JSON.stringify(body)
    });
    const before=await api('company-profile',200,boss);
    assert.equal((await put(customer,{defaultCity:'QA'})).status,403);
    assert.equal((await put(boss,{companyLogo:'data:image/png;base64,AAAA'})).status,400);
    const staffPhone='13800000009';
    await db.query("INSERT INTO backstage_accounts(name,role,phone) VALUES('QA','store_staff',$1)",[staffPhone]);
    assert.equal((await put(boss,{customerServicePhone:'+86 '+staffPhone})).status,400);
    assert.equal((await put(boss,{defaultCity:'QA'})).status,200);
    const result=await api('miniprogram',200);
    assert.equal(result.companyProfile.defaultCity,'QA');
    assert.equal(result.companyProfile.companyName,before.companyName);
    assert.equal(result.companyProfile.introduction,before.introduction);
    const logo='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    assert.equal((await put(boss,{companyLogo:logo})).status,200);
    assert.equal((await api('miniprogram',200)).companyProfile.companyLogo,logo);
    assert.equal((await put(boss,{companyLogo:''})).status,200);
    assert.equal((await api('miniprogram',200)).companyProfile.companyLogo,'');
  });
  await t.test('QA accounts cannot log in outside the named acceptance database', async () => {
    const username = 'qa_' + randomUUID();
    const { rows: [row] } = await db.query(
      "INSERT INTO user_accounts(username, password_hash, role) VALUES ($1,$2,'customer') RETURNING id",
      [username, randomUUID()]);
    const previous = process.env.ALLOW_QA_ACCOUNTS;
    try {
      process.env.ALLOW_QA_ACCOUNTS = 'true';
      const failure = await api('auth/login', 401, null, { username, password: 'unused' });
      assert.equal(failure.code, 'ACCOUNT_NOT_FOUND');
      assert.equal(failure.detail, undefined);
      await assert.rejects(
        () => db.transaction(client => auth.issueSession(client, row.id, { method: 'test' })),
        { code: 'ACCOUNT_DISABLED' }
      );
    } finally {
      if (previous === undefined) delete process.env.ALLOW_QA_ACCOUNTS;
      else process.env.ALLOW_QA_ACCOUNTS = previous;
    }
  });
  await t.test('profile binds by account, edits stay pending and cannot change review fields', async () => {
    ayi = await api(post + 'ayi-profile', 200, worker, { ...profile, status: '已认证', featured: true });
    assert.equal(ayi.status, '待审核');
    const pending = await api(post + 'applications', 409, worker, { demandId: 1 });
    assert.match(pending.error, /审核通过/);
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
    const keyed = { ...job, requestKey: randomUUID() };
    const [first, second] = await Promise.all([api(post + 'demands', 201, customer, keyed), api(post + 'demands', 201, customer, keyed)]);
    assert.equal(first.demandId, second.demandId);
    demand = first.accessToken ? first : second;
    await api(post + 'demands', 409, customer, { ...keyed, city: '上海' });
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
  await t.test('explicit demo profiles are excluded without changing review state',async()=>{
    const {rows:[before]}=await db.query('SELECT intro,status FROM ayis WHERE id=$1',[ayi.id]);
    try {
      await db.query("UPDATE ayis SET intro='演示数据：QA' WHERE id=$1",[ayi.id]);
      assert.ok(!(await api('miniprogram',200)).ayis.some(a=>a.id===ayi.id));
      assert.equal((await db.query('SELECT status FROM ayis WHERE id=$1',[ayi.id])).rows[0].status,before.status);
      await db.query("UPDATE ayis SET intro='Local auth test profile' WHERE id=$1",[ayi.id]);
      assert.ok(!(await api('miniprogram',200)).ayis.some(a=>a.id===ayi.id));
      const {rows:[store]}=await db.query("INSERT INTO stores(name,intro,visible) VALUES ('QA','临时联调演示数据',true) RETURNING id");
      assert.ok(!(await catalog.getMiniprogramData(false)).stores.some(item=>item.id===store.id));
      await db.query('DELETE FROM stores WHERE id=$1',[store.id]);
    } finally { await db.query('UPDATE ayis SET intro=$2 WHERE id=$1',[ayi.id,before.intro]); }
  });
  await t.test('portrait requires consent for each image and never exposes credentials',async()=>{
    const put=async(body,session=boss)=>(await fetch(base+'ayis/'+ayi.id,{
      method:'PUT',headers:{authorization:'Bearer '+session.token,'content-type':'application/json'},body:JSON.stringify(body)
    })).status;
    const read=async()=> (await api('miniprogram',200)).ayis.find(a=>a.id===ayi.id);
    const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const second='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
    assert.equal(await put({image,imageAuthorized:true},customer),403);
    assert.equal(await put({image:'data:image/png;base64,AAAA'}),400);
    assert.equal(await put({image}),200);
    assert.equal((await read()).portraitPath,undefined);
    assert.equal(await put({image,imageAuthorized:true,idCardImage:image}),400);
    assert.equal(await put({image,imageAuthorized:true,workHistory:'电话 13800000000'}),200);
    const card=await read();
    assert.equal(card.workHistory,'');
    assert.equal(card.skillStatus,'未提供');
    assert.deepEqual(card.reviews,[]);
    await db.query('INSERT INTO ayi_review_links(review_id,ayi_id) SELECT id,$1 FROM reviews WHERE status=\'visible\' LIMIT 1',[ayi.id]);
    const linked=await read();
    assert.equal(linked.reviews.length,1);
    assert.deepEqual(Object.keys(linked.reviews[0]).sort(),['content','rating']);
    await db.query("UPDATE reviews SET status='hidden' WHERE id IN (SELECT review_id FROM ayi_review_links WHERE ayi_id=$1)",[ayi.id]);
    assert.deepEqual((await read()).reviews,[]);
    assert.equal(await put({skillCertImage:second,skillVerified:true}),200);
    assert.equal((await read()).skillStatus,'已核验');
    assert.equal(await put({skillCertImage:''}),200);
    assert.equal((await read()).skillStatus,'未提供');
    assert(!JSON.stringify(card).includes('base64'));
    const url=new URL(card.portraitPath,base);
    assert.equal((await fetch(url)).status,200);
    assert.equal(await put({visible:false}),200);
    assert.equal((await fetch(url)).status,404);
    assert.equal(await put({visible:true,image:second}),200);
    assert.equal((await fetch(url)).status,404);
    assert.equal((await read()).portraitPath,undefined);
    assert.equal(await put({image:second,imageAuthorized:true}),200);
    const next=new URL((await read()).portraitPath,base);
    assert.notEqual(url.href,next.href);
    assert.equal(await put({image:'',workHistory:''}),200);
    assert.equal((await fetch(next)).status,404);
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
    const booking = { ...contact, date: '周日', ayiId: ayi.id, requestKey: randomUUID(), ayiName: '伪造', status: '已成交' };
    const [row, retry] = await Promise.all([api(post + 'appointments', 201, customer, booking), api(post + 'appointments', 201, customer, booking)]);
    assert.equal(row.id, retry.id);
    assert.equal(row.ayiName, profile.name);
    assert.equal(row.status, '待安排');
    assert.equal((await api(post + 'me', 200, customer)).appointments[0].id, row.id);
    assert.equal((await api(post + 'me', 200, other)).appointments.length, 0);
    assert.ok((await api('appointments', 200, boss)).some((a) => a.id === row.id));
    await db.query("INSERT INTO ayi_availability(ayi_id,service_status) VALUES($1,'working') ON CONFLICT (ayi_id) DO UPDATE SET service_status='working'",[ayi.id]);
    await api(post+'appointments',409,customer,{...booking,requestKey:randomUUID()});
    assert.equal((await api(post+'appointments',201,customer,booking)).id,row.id);
    await db.query("UPDATE ayi_availability SET service_status='available' WHERE ayi_id=$1",[ayi.id]);
  });
  await t.test('one application per job, no private address, no application to a closed job', async () => {
    const body = { demandId: demand.demandId, ayiPhone: 'invalid', budget: '伪造' };
    const attempts = await Promise.allSettled([api(post + 'applications', 201, worker, body), api(post + 'applications', 201, worker, body)]);
    assert.equal(attempts.filter((attempt) => attempt.status === 'fulfilled').length, 1);
    const saved = attempts.find((attempt) => attempt.status === 'fulfilled').value;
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
  await t.test('customer detail page declines and then confirms the next recommendation over HTTP',async()=>{
    const {demandId}=await api(post+'demands',201,customer,{...job,requestKey:randomUUID()});
    const {rows:[next]}=await db.query("SELECT id FROM ayis WHERE visible AND status='已认证' AND id<>$1 LIMIT 1",[ayi.id]);
    await db.query("UPDATE demands SET status='匹配中' WHERE id=$1",[demandId]);
    const recommend=async id=>(await db.query(
      'INSERT INTO demand_matches(demand_id,ayi_id) VALUES ($1,$2) RETURNING id',[demandId,id])).rows[0].id;
    const route=post+'demands/'+demandId;
    const app={
      isLoggedIn:()=>true,findCustomerDemandAccess:()=>null,globalData:{ayis:[]},
      loadCatalog:async()=>{app.globalData.ayis=(await api('miniprogram',200)).ayis;},
      fetchCustomerDemand:async()=> (await api(route,200,customer)).demand,
      fetchCustomerDemandMatches:async()=> (await api(route+'/matches',200,customer)).matches,
      decideDemandMatch:(matchId,id,decision)=>api(post+'demand-matches/'+matchId+'/decision',200,customer,{demandId:id,decision})
    };
    let page,modal,prompts=0;
    const file=path.resolve(__dirname,'../../frontend/pages/demand-detail/demand-detail.js');
    require('node:vm').runInNewContext(fs.readFileSync(file,'utf8'),{
      require:require('node:module').createRequire(file),getApp:()=>app,Page:p=>{page=p;},
      wx:{showModal(m){modal=m;prompts++;},showLoading(){},hideLoading(){},showToast(){}}
    });
    page.setData=values=>Object.assign(page.data,values);
    page.onLoad({id:demandId});
    for (const [id,method,status] of [[ayi.id,'rejectMatch','客户已拒绝'],[next.id,'confirmMatch','客户已确认']]) {
      const match=await recommend(id);
      await page.onShow();
      assert.equal(page.data.error,'');
      const event={currentTarget:{dataset:{id:match}}};
      page[method](event);
      page[method](event);
      await modal.success({confirm:true});
      modal.complete();
      assert.equal(page.data.matches.find(m=>m.id===match).status,status);
    }
    assert.equal(prompts,2);
    assert.equal(page.data.demand.status,'已匹配');
  });
  await t.test('recommendation confirmation is scoped and replay does not roll back later status', async () => {
    const item = await api(post + 'demands', 201, customer, job);
    await db.query("UPDATE demands SET status='匹配中' WHERE id=$1", [item.demandId]);
    const { rows: [match] } = await db.query(
      'INSERT INTO demand_matches(demand_id,ayi_id) VALUES ($1,$2) RETURNING id', [item.demandId, ayi.id]);
    const path = post + 'demand-matches/' + match.id + '/decision';
    const confirm = { demandId: item.demandId, decision: 'confirm' };
    await api(path, 403, other, confirm);
    await api(path, 403, worker, confirm);
    await Promise.all([api(path, 200, customer, confirm), api(path, 200, customer, confirm)]);
    assert.equal((await api(post + 'demands/' + item.demandId, 200, customer)).demand.status, '已匹配');
    await db.query("UPDATE demands SET status='已成交' WHERE id=$1", [item.demandId]);
    await api(path, 200, customer, confirm);
    await api(path, 409, customer, { ...confirm, decision: 'reject' });
    assert.equal((await db.query('SELECT status FROM demands WHERE id=$1', [item.demandId])).rows[0].status, '已成交');
  });
  await t.test('manual dispatch retries return the same record', async () => {
    const payload = { ayiName: '验收阿姨', requestKey: randomUUID() };
    const [first, retry] = await Promise.all([api('orderDispatches', 201, boss, payload), api('orderDispatches', 201, boss, payload)]);
    assert.equal(first.id, retry.id);
    await api('orderDispatches', 409, boss, { ...payload, note: 'changed' });
  });
  await t.test('simulated WeChat code exchange keeps distinct stable accounts for both V020 roles', async (ctx) => {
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
    assert.notEqual(second.user.id, first.user.id);
    assert.equal(first.user.role, 'customer');
    assert.equal(second.user.role, 'ayi');
    const again = await api('auth/wechat-login', 200, null, { code: randomUUID(), role: 'customer' });
    assert.equal(again.user.id, first.user.id);
    assert.ok(!JSON.stringify(first).includes(openid));
    assert.equal((await api(post + 'me', 200, second)).applications.length, 0);
    const submitted = await api(post+'ayi-profile',200,second,{...profile,phone:'13900000202'});
    assert.equal(submitted.status,'待审核');
    const vacancy = await api(post+'demands',201,first,{...job,requestKey:randomUUID()});
    const application = {demandId:vacancy.demandId};
    await api(post+'applications',409,second,application);
    const review = await fetch(base+'ayis/'+submitted.id,{
      method:'PUT',headers:{authorization:'Bearer '+boss.token,'content-type':'application/json'},
      body:JSON.stringify({status:'已认证'})
    });
    assert.equal(review.status,200);
    const receipt = await api(post+'applications',201,second,application);
    assert.ok(receipt.id);
    const {rows:messages} = await db.query(
      'SELECT message_type FROM notifications WHERE recipient_user_id=$1',[second.user.id]);
    for (const kind of ['review_result','application_submitted']) {
      assert(messages.some(message=>message.message_type===kind),kind);
    }
    process.env.WECHAT_MINIPROGRAM_APPID = '';
    process.env.WECHAT_MINIPROGRAM_SECRET = '';
  });
  await t.test('phone login exchanges separate codes, signs sessions, logs out and restores each role', async ctx=>{
    const {Readable}=require('node:stream');
    const {EventEmitter}=require('node:events');
    const https=require('node:https');
    const openid=randomUUID(), key=randomUUID();
    process.env.WECHAT_MINIPROGRAM_APPID=randomUUID();
    process.env.WECHAT_MINIPROGRAM_SECRET=randomUUID();
    let tokens=0, phones=0;
    const reply=(cb,data)=>process.nextTick(()=>cb(Readable.from([JSON.stringify(data)])));
    ctx.mock.method(https,'get',(url,options,cb)=>{
      const parsed=new URL(url);
      if (parsed.pathname==='/sns/jscode2session') reply(cb,{openid});
      else {
        assert.equal(parsed.pathname,'/cgi-bin/token');
        tokens++;
        reply(cb,{access_token:key,expires_in:7200});
      }
      return new EventEmitter();
    });
    ctx.mock.method(https,'request',(url,options,cb)=>{
      assert.equal(new URL(url).pathname,'/wxa/business/getuserphonenumber');
      assert.equal(new URL(url).searchParams.get('access_token'),key);
      const request=new EventEmitter();
      request.write=body=>assert.ok(JSON.parse(body).code);
      request.end=()=>{phones++;reply(cb,{phone_info:{purePhoneNumber:'13909997891',countryCode:'86'}});};
      return request;
    });
    try {
      const login=role=>api('auth/wechat-phone-login',200,null,{role,loginCode:randomUUID(),phoneCode:randomUUID()});
      const customer=await login('customer');
      await api(post+'me',200,customer);
      await api('auth/logout',200,customer,{});
      await api(post+'me',401,customer);
      const worker=await login('ayi');
      assert.equal(worker.user.role,'ayi');
      assert.notEqual(worker.user.id,customer.user.id);
      await api(post+'me',200,worker);
      assert.equal((await login('customer')).user.id,customer.user.id);
      assert.equal(tokens,1);
      assert.equal(phones,3);
    } finally {
      process.env.WECHAT_MINIPROGRAM_APPID='';
      process.env.WECHAT_MINIPROGRAM_SECRET='';
    }
  });
  await t.test('staff phone use does not block mini-program phone login or merge role accounts', async (ctx) => {
    const {Readable}=require('node:stream');
    const {EventEmitter}=require('node:events');
    const https=require('node:https');
    const bcrypt=require('bcryptjs');
    const openidA=randomUUID(), openidB=randomUUID(), openidC=randomUUID();
    const codeToOpenid=new Map(), phoneByCode=new Map();
    process.env.WECHAT_MINIPROGRAM_APPID=randomUUID();
    process.env.WECHAT_MINIPROGRAM_SECRET=randomUUID();
    const reply=(cb,data)=>process.nextTick(()=>cb(Readable.from([JSON.stringify(data)])));
    ctx.mock.method(https,'get',(url,options,cb)=>{
      const parsed=new URL(url);
      if(parsed.pathname==='/sns/jscode2session') reply(cb,{openid:codeToOpenid.get(parsed.searchParams.get('js_code'))||openidA});
      else {
        assert.equal(parsed.pathname,'/cgi-bin/token');
        reply(cb,{access_token:'identity-domain-token',expires_in:7200});
      }
      return new EventEmitter();
    });
    ctx.mock.method(https,'request',(url,options,cb)=>{
      assert.equal(new URL(url).pathname,'/wxa/business/getuserphonenumber');
      const request=new EventEmitter(); let body='';
      request.write=chunk=>{body+=chunk;};
      request.end=()=>reply(cb,{phone_info:{purePhoneNumber:phoneByCode.get(JSON.parse(body).code),countryCode:'86'}});
      return request;
    });
    const wxLogin=async (openid,role='customer')=>{
      const code=randomUUID(); codeToOpenid.set(code,openid);
      return api('auth/wechat-login',200,null,{code,role});
    };
    const phoneLogin=async (openid,role,phone,expected=200)=>{
      const loginCode=randomUUID(), phoneCode=randomUUID();
      codeToOpenid.set(loginCode,openid); phoneByCode.set(phoneCode,phone);
      return api('auth/wechat-phone-login',expected,null,{loginCode,phoneCode,role});
    };
    try {
      const {rows:[qaStore]}=await db.query('INSERT INTO stores(name) VALUES($1) RETURNING id',['QA 身份域门店']);
      const staffPhone='13909997892';
      const staffCreated=await api('auth/staff-accounts',201,boss,{
        name:'QA 同号店长',phone:staffPhone,role:'store_manager',store_id:qaStore.id,account_status:'active'
      });
      const staff=staffCreated.account;
      assert.equal(staff.role,'store_manager');
      const customer=await wxLogin(openidA,'customer');
      const ayi=await wxLogin(openidA,'ayi');
      assert.notEqual(customer.user.id,ayi.user.id);
      assert.notEqual(customer.user.id,staff.id);
      assert.equal((await wxLogin(openidA,'customer')).user.id,customer.user.id);
      const phoneCustomer=await phoneLogin(openidA,'customer',staffPhone);
      assert.equal(phoneCustomer.user.id,customer.user.id);
      assert.equal(phoneCustomer.user.role,'customer');
      const phoneRows=(await db.query('SELECT id,role,phone,phone_verified_at FROM user_accounts WHERE phone=$1 ORDER BY id',[staffPhone])).rows;
      assert.equal(phoneRows.length,2);
      assert.ok(phoneRows.find(row=>row.id===customer.user.id).phone_verified_at);
      assert.equal(phoneRows.find(row=>row.id===staff.id).phone_verified_at,null);
      const phoneAyi=await phoneLogin(openidA,'ayi',staffPhone);
      assert.equal(phoneAyi.user.id,ayi.user.id);
      assert.equal(phoneAyi.user.role,'ayi');
      await api('auth/staff-accounts',403,phoneCustomer);
      const staffLogin=await api('auth/login',200,null,{identifier:staffPhone,password:staff.temporary_password});
      assert.equal(staffLogin.user.id,staff.id);
      assert.equal(staffLogin.user.role,'store_manager');

      const conflict=await phoneLogin(openidB,'customer',staffPhone,409);
      assert.equal(conflict.code,'ACCOUNT_MERGE_REQUIRED');
      const secondPhone='13909997893';
      const secondStaff=await api('auth/staff-accounts',201,boss,{
        name:'QA 同号老师',phone:secondPhone,role:'store_staff',store_id:qaStore.id,account_status:'active'
      });
      const freshCustomer=await phoneLogin(openidB,'customer',secondPhone);
      assert.notEqual(freshCustomer.user.id,secondStaff.account.id);
      assert.equal(freshCustomer.user.role,'customer');
      assert.deepEqual((await db.query('SELECT role FROM user_accounts WHERE phone=$1 ORDER BY role',[secondPhone])).rows.map(row=>row.role),['customer','store_staff']);

      const miniOnlyPhone='13909997894';
      await wxLogin(openidC,'customer');
      const miniOnly=await phoneLogin(openidC,'customer',miniOnlyPhone);
      assert.equal(miniOnly.user.role,'customer');
      const staffWithMiniPhone=await api('auth/staff-accounts',201,boss,{
        name:'QA 共享小程序电话老师',phone:miniOnlyPhone,role:'store_staff',store_id:qaStore.id,account_status:'active'
      });
      assert.ok(staffWithMiniPhone.account.id);
      await api('auth/staff-accounts',409,boss,{
        name:'QA 重复员工电话',phone:miniOnlyPhone,role:'store_staff',store_id:qaStore.id,account_status:'active'
      });

      const password='CustomerPass!234';
      const customerOnlyPhone='13909997895';
      await db.query(
        "INSERT INTO user_accounts(username,phone,password_hash,role) VALUES($1,$2,$3,'customer')",
        [randomUUID(),customerOnlyPhone,await bcrypt.hash(password,4)]
      );
      const notBackstage=await api('auth/login',401,null,{identifier:customerOnlyPhone,password});
      assert.equal(notBackstage.code,'ACCOUNT_NOT_FOUND');
    } finally {
      process.env.WECHAT_MINIPROGRAM_APPID='';
      process.env.WECHAT_MINIPROGRAM_SECRET='';
    }
  });
  await t.test('public configuration follows HQ create, edit, visibility and removal', async () => {
    for (const resource of ['banners','serviceModules']) {
      const title='QA-'+randomUUID();
      const created=await api(resource+(resource==='serviceModules'?'?moduleType=highlight':''),201,boss,{title,visible:true,sort:1});
      const lookup=async()=> (await api('miniprogram',200))[resource].find(r=>r.id===created.id);
      const save=async (body,method='PUT')=>{
        const res=await fetch(base+resource+'/'+created.id,{method,headers:{
          authorization:'Bearer '+boss.token,'content-type':'application/json'},body:JSON.stringify(body)});
        assert.equal(res.status,200);
      };
      const first=await lookup();
      assert.equal(first.title,title);
      assert.ok(!('createdAt' in first || 'updatedAt' in first));
      await save({title:title+'-edited',visible:false});
      assert.equal(await lookup(),undefined);
      await save({visible:true});
      assert.equal((await lookup()).title,title+'-edited');
      await save({},'DELETE');
      assert.equal(await lookup(),undefined);
    }
  });
  await t.test('HQ phone and paired map updates reach both roles and customer submissions reach HQ', async () => {
    const put = (path, body) => fetch(base+path,{method:'PUT',
      headers:{authorization:'Bearer '+boss.token,'content-type':'application/json'},body:JSON.stringify(body)});
    const phone = '01012345678';
    assert.equal((await put('company-profile',{customerServicePhone:phone})).status,200);
    const {id}= (await api('miniprogram',200)).stores[0];
    const path = 'stores/'+id;
    for (const invalid of [{latitude:20},{latitude:0,longitude:0},{latitude:120,longitude:30}]) {
      assert.equal((await put(path,invalid)).status,400);
    }
    const point={latitude:39.123456,longitude:116.654321};
    assert.equal((await put(path,point)).status,200);
    for (const session of [customer,worker]) {
      const data=await api('miniprogram',200,session);
      const store=data.stores.find(r=>r.id===id);
      assert.equal(store.phone,phone);
      assert.equal(data.companyProfile.customerServicePhone,phone);
      assert.equal(Number(store.latitude),point.latitude);
      assert.equal(Number(store.longitude),point.longitude);
    }
    assert.equal((await put(path,{address:'QA',...point})).status,200);
    assert.equal(Number((await api('miniprogram',200)).stores.find(r=>r.id===id).latitude),0);
    const demand=await api(post+'demands',201,customer,{...job,requestKey:randomUUID()});
    assert.ok((await api('demands',200,boss)).some(r=>Number(r.id)===Number(demand.demandId)));
  });
  await t.test('notifications, logout and session expiry work without a bound phone', async () => {
    assert.ok((await api('notifications/unread-count', 200, worker)).count >= 1);
    assert.ok((await api('notifications/unread-count', 200, customer)).count >= 2);
    assert.equal((await api('notifications/unread-count', 200, other)).count, 1);
    const interviews = await api('notifications?messageType=interview',200,customer);
    assert.ok(interviews.items.some(row=>row.messageType==='appointment_submitted'));
    assert.ok(interviews.items.every(row=>/appointment|interview/.test(row.messageType)));
    const mark=(session,path)=>fetch(base+'notifications/'+path,{
      method:'PUT',headers:{authorization:'Bearer '+session.token}});
    const readPath=interviews.items[0].id+'/read';
    const unread=async session=>(await api('notifications/unread-count',200,session)).count;
    const initial=await unread(customer);
    assert.equal((await mark(other,readPath)).status,404);
    assert.equal(await unread(customer),initial);
    const reads=await Promise.all([mark(customer,readPath),mark(customer,readPath)]);
    assert.ok(reads.every(r=>r.status===200));
    assert.equal(await unread(customer),initial-1);
    assert.equal((await mark(customer,'read-all')).status,200);
    assert.equal(await unread(customer),0);
    assert.equal(await unread(other),1);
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
