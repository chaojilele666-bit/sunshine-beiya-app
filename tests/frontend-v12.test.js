const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const filename = require.resolve('../frontend/app.js');
function boot(platform = 'devtools', role = 'customer') {
  const requests = [], storage = new Map();
  let app;
  const wx = {
    getAccountInfoSync: () => ({ miniProgram: { envVersion: 'develop' } }),
    getDeviceInfo: () => ({ platform }),
    getStorageSync: k => storage.get(k),
    setStorageSync: (k, v) => storage.set(k, v),
    removeStorageSync: k => storage.delete(k), removeTabBarBadge: () => {},
    request: options => requests.push(options)
  };
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    wx, require: require('node:module').createRequire(filename), App: value => { app = value; }
  });
  Object.assign(app.globalData, { authToken: 'test', role, authUser: { id: 1, role } });
  app.requestNotificationSubscriptions = () => {};
  return { app, requests, wx };
}

test('local catalog only exposes card fields and does not call private cloud routes', async () => {
  const { app, requests } = boot();
  const pending = app.loadCatalog();
  assert.equal(requests.length, 1);
  assert.equal(requests[0].url, 'http://localhost:5188/api/miniprogram');
  assert.equal(requests[0].header.Authorization, undefined);
  requests[0].success({ statusCode: 200, data: {
    source: 'postgres', stores: [{ id: 1 }], serviceModules: [], banners: [],
    ayis: [{ id: 2, name: '张某', phone: 'private' }],
    demands: [{ id: 3, phone: 'private', address: 'private', followNote: 'private' }]
  } });
  const catalog = await pending;
  assert.equal(catalog.ayis[0].name, '张阿姨');
  assert.equal(app.globalData.backendStores.length, 1);
  assert.ok(!JSON.stringify([catalog, app.globalData]).includes('private'));
  assert.equal(await app.loadCatalog(), catalog);
  assert.equal(requests.length, 1);
});

test('expired private session clears auth and returns to login once', async () => {
  const { app, requests, wx } = boot();
  const redirects = [];
  wx.showToast = () => {};
  app.getCurrentPageUrl = () => '/pages/mine/mine';
  app.redirectToLogin = url => redirects.push(url);
  const first = app.requestBackend('miniprogram/me');
  const second = app.requestBackend('miniprogram/me');
  const assertions = Promise.all([assert.rejects(first, /登录已过期/), assert.rejects(second, /账号状态已变化/)]);
  for (const request of requests) request.success({ statusCode: 401, data: {} });
  await assertions;
  assert.deepEqual(redirects, ['/pages/mine/mine']);
  assert.equal(app.globalData.authToken, '');
});

test('uncertain appointment retry reuses its key and confirmed new submission gets a new key', async () => {
  const { app, requests } = boot();
  const data = { ayiId: 1, date: '周日' };
  const first = app.addAppointment(data);
  const failed = assert.rejects(first);
  requests[0].fail({ errMsg: 'request:fail timeout' });
  await failed;
  const retry = app.addAppointment(data);
  assert.equal(requests[1].data.requestKey, requests[0].data.requestKey);
  requests[1].success({ statusCode: 201, data: { id: 1 } });
  await retry;
  const next = app.addAppointment(data);
  assert.notEqual(requests[2].data.requestKey, requests[1].data.requestKey);
  requests[2].success({ statusCode: 201, data: { id: 2 } });
  await next;
});

test('local writes use dedicated routes, reject the wrong role and reload saved records', async () => {
  for (const [role, method, route, field] of [
    ['customer', 'addAppointment', 'appointments', 'appointments'],
    ['ayi', 'saveAyiProfile', 'ayi-profile', 'profile'],
    ['ayi', 'addApplication', 'applications', 'applications']
  ]) {
    const wrong = boot('devtools', role === 'ayi' ? 'customer' : 'ayi');
    await assert.rejects(wrong.app[method]({}), /身份/);
    assert.equal(wrong.requests.length, 0);
    const { app, requests } = boot('devtools', role);
    const pending = app[method]({ demandId: 7 });
    assert.equal(requests[0].url, 'http://localhost:5188/api/miniprogram/' + route);
    assert.equal(requests[0].method, 'POST');
    assert.equal(requests[0].header.Authorization, 'Bearer test');
    requests[0].success({ statusCode: 200, data: { id: 1 } });
    await pending;
    const reload = app.loadMyRecords();
    assert.equal(requests[1].url, 'http://localhost:5188/api/miniprogram/me');
    const data = role === 'customer' ? { appointments: [], demands: [] } : { profile: null, applications: [] };
    data[field] = field === 'profile' ? { id: 2 } : [{ id: 2 }];
    requests[1].success({ statusCode: 200, data: { ok: true, ...data } });
    await reload;
    assert.equal(app.globalData.accountError, '');
    assert.equal(field === 'profile' ? app.globalData.ayiProfile.id : app.globalData[field][0].id, 2);
  }
});

test('an older response cannot overwrite another session', async () => {
  const { app, requests } = boot();
  const read = app.loadMyRecords();
  app.globalData.authToken = 'other';
  requests[0].success({ statusCode: 200, data: { ok: true, appointments: [{ id: 4 }], demands: [] } });
  await read;
  assert.equal(app.globalData.appointments.length, 0);
});

test('local demand access travels only in the request header', async () => {
  const { app, requests } = boot();
  const create = app.addDemand({ serviceType: '保洁' });
  assert.equal(requests[0].url, 'http://localhost:5188/api/miniprogram/demands');
  requests[0].success({ statusCode: 200, data: { ok: true, demandId: 7, accessToken: 'sample', demand: { id: 7 } } });
  await create;
  const detail = app.fetchCustomerDemand(7);
  assert.equal(requests[1].url, 'http://localhost:5188/api/miniprogram/demands/7');
  assert.equal(requests[1].header['X-Demand-Access-Token'], 'sample');
  requests[1].success({ statusCode: 200, data: { demand: { id: 7 } } });
  assert.equal((await detail).id, 7);
});

test('device targets HTTPS and requires server confirmation', async () => {
  const { app, requests } = boot('ios');
  const pending = app.addAppointment({});
  assert.equal(requests[0].url, 'https://api.ygbyservice.com/api/miniprogram/appointments');
  requests[0].success({ statusCode: 200, data: { ok: true } });
  await assert.rejects(pending, /确认/);
  assert.equal(app.globalData.appointments.length, 0);
});

test('WeChat and phone login never silently replace a selected identity', async () => {
  for (const method of ['loginWithWechat', 'loginWithWechatPhone']) {
    for (const role of ['ayi', 'customer']) {
      const { app, requests } = boot('devtools', role);
      app.clearAuth();
      app.ensureWechatLogin = async () => 'fake';
      const attempt = app[method]('phone');
      await Promise.resolve();
      assert.equal(requests[0].data.role, role);
      const other = role === 'ayi' ? 'customer' : 'ayi';
      requests[0].success({statusCode: 200, data: {token: 'discard', user: {id: 3, role: other}}});
      await assert.rejects(attempt, role === 'ayi' ? /已绑定客户/ : /已绑定阿姨/);
      assert.equal(app.globalData.role, role);
      assert.equal(app.globalData.authToken, '');
      assert.equal(app.globalData.authUser, null);
      assert.match(requests[1].url, /auth\/logout$/);
      assert.equal(requests[1].header.Authorization, 'Bearer discard');
      const retry = app[method]('phone');
      await Promise.resolve();
      requests[2].success({statusCode: 200, data: {token: 'valid', user: {id: 4, role}}});
      await retry;
      assert.equal(app.globalData.authUser.role, role);
    }
  }
});

test('resumeAfterLogin reLaunches tab target after leaving the login page', () => {
  const { app, wx } = boot();
  const calls = [];
  wx.getStorageSync = (key) => (String(key).includes('miniprogramLoginRedirect') ? '/pages/home/home' : undefined);
  wx.reLaunch = (options) => calls.push(['reLaunch', options.url]);
  wx.switchTab = (options) => calls.push(['switchTab', options.url]);
  app.resumeAfterLogin('/pages/home/home');
  assert.deepEqual(calls, [['reLaunch', '/pages/home/home']]);
});

test('public catalog shares overlapping reads and retries after failure', async () => {
  const { app, requests } = boot();
  const first = app.loadCatalog();
  assert.equal(app.loadCatalog({ force: true }), first);
  assert.equal(requests.length, 1);
  requests[0].fail({ errMsg: 'request:fail timeout' });
  assert.equal(await first, null);
  const retry = app.loadCatalog({ force: true });
  assert.match(requests[1].url, /miniprogram\?_=/);
  const data = { source: 'postgres', ayis: [], demands: [], stores: [], serviceModules: [], banners: [] };
  requests[1].success({ statusCode: 200, data });
  await retry;
  assert.equal(app.globalData.backendReady, true);
  assert.equal(app.catalogRequest, null);
});

test('page refresh coalesces reads and reflects a changed store without waiting for cache expiry', async () => {
  const {app,requests} = boot();
  app.globalData.authToken = '';
  const data = {source:'postgres',ayis:[],demands:[],stores:[{id:1,name:'A'}],serviceModules:[],banners:[]};
  const initial = app.loadBackendData();
  requests[0].success({statusCode:200,data});
  await initial;
  const refresh = Promise.all([app.loadBackendData(),app.loadBackendData()]);
  assert.equal(requests.length,2);
  requests[1].success({statusCode:200,data:{...data,stores:[{id:1,name:'B'}]}});
  await refresh;
  assert.equal(app.globalData.backendStores[0].name,'B');
});

test('duplicate image reads share one request and retry after timeout or invalid content', async () => {
  const {app,requests,wx} = boot();
  const url='http://localhost:5188/api/registration-photo/2/1/1';
  const first = app.resolveImageForDisplay(url);
  assert.equal(app.resolveImageForDisplay(url),first);
  assert.equal(requests.length,1);
  requests[0].fail({errMsg:'request:fail timeout'});
  assert.equal(await first,'');
  const invalid=app.resolveImageForDisplay(url);
  requests[1].success({statusCode:200,header:{'Content-Type':'text/html'},data:new ArrayBuffer(8)});
  assert.equal(await invalid,'');
  wx.env={USER_DATA_PATH:'/tmp'};
  wx.getFileSystemManager=()=>({writeFile:options=>options.success()});
  const retry=app.resolveImageForDisplay(url);
  requests[2].success({statusCode:200,header:{'content-type':'image/jpeg'},data:new ArrayBuffer(8)});
  assert.match(await retry,/\.jpg$/);
});

test('Beijing display handles offsets and midnight without editing the API record', () => {
  const { displayRecord, formatTime } = require('../frontend/utils/time');
  const row = Object.freeze({ id: 1, createdAt: '2026-12-15T16:05:00.000Z' });
  assert.deepEqual(displayRecord(row), { id: 1, createdAt: '2026-12-16 00:05' });
  assert.equal(formatTime('2026-12-16T09:05:00+08:00'), '2026-12-16 09:05');
  assert.equal(formatTime('2026-12-16 09:05'), '2026-12-16 09:05');
  assert.equal(formatTime(null), '');
});

test('unread count requests coalesce and expired accounts cannot reset the new badge',async ()=>{
  const {app,requests,wx}=boot();
  const updates=[];
  wx.setTabBarBadge=({text})=>updates.push(text);
  const first=app.fetchUnreadCount();
  assert.equal(first,app.fetchUnreadCount());
  app.clearAuth();
  app.globalData.authToken='next';
  const next=app.fetchUnreadCount();
  requests[1].success({statusCode:200,data:{count:3}});
  assert.equal(await next,3);
  requests[0].success({statusCode:200,data:{count:4}});
  await first;
  assert.deepEqual(updates,['3']);
});

test('public cards omit unavailable fields and format salary only once',async ()=>{
  const {app,requests}=boot();
  const pending=app.loadCatalog();
  requests[0].success({statusCode:200,data:{source:'postgres',stores:[],banners:[],serviceModules:[],demands:[],
    ayis:[{id:1,hometown:null,age:null,experience:0,salary:'面议'},{id:2,salary:'8000/月'}]}});
  await pending;
  const [first,second]=app.globalData.ayis;
  assert.equal(first.summary,'0 年经验');
  assert.equal(first.salaryText,'面议');
  assert.equal(second.salaryText,'¥8000/月');
});

test('catalog refresh removes revoked portraits and ignores expired start dates',async()=>{
  const {app,requests}=boot();
  const path='/api/ayi-photo/1/'+'0'.repeat(32);
  for (const portraitPath of [path,undefined]) {
    const pending=app.loadCatalog({force:true});
    requests.at(-1).success({statusCode:200,data:{source:'postgres',stores:[],banners:[],serviceModules:[],demands:[],
      ayis:[{id:1,portraitPath,image:'private',startDate:'2000-01-01',availableTime:'需预约',regions:['东城']}]}});
    await pending;
    const card=app.globalData.ayis[0];
    assert.equal(card.portrait,portraitPath?'http://localhost:5188'+path:'');
    assert.equal(card.schedule,'需预约');
    assert.equal(card.area,'东城');
  }
});

test('service directory intersects six real fields and resets selections',t=>{
  let page;
  global.Page=p=>{page=p;};
  const path=require.resolve('../frontend/pages/service/service');
  delete require.cache[path];
  require(path);
  t.after(()=>{delete global.Page;delete global.getApp;delete require.cache[path];});
  const first={id:1,age:40,experience:5,salary:'8000',regions:['东城','西城'],schedule:'下周',liveType:'住家'};
  const other={id:2,age:45,experience:0,salary:'面议',regions:[],schedule:'今天',liveType:'不住家'};
  global.getApp=()=>({globalData:{role:'customer',ayis:[first,other]}});
  page.setData=values=>Object.assign(page.data,values);
  page.refreshPage();
  assert.equal(page.data.groups.length,6);
  for (const [index,group] of page.data.groups.entries()) {
    const choice=group.key==='regions'?'西城':String(first[group.key]);
    page.selectOption({currentTarget:{dataset:{index}},detail:{value:group.options.indexOf(choice)}});
    assert.deepEqual(page.data.visibleAyis.map(a=>a.id),[1]);
  }
  assert.equal(page.data.filterCount,6);
  page.showFilter({currentTarget:{dataset:{key:'reset'}}});
  assert.equal(page.data.visibleAyis.length,2);
});

test('logout clears records immediately and old responses cannot log out the next user',async()=>{
  const {app,requests}=boot();
  app.globalData.appointments=[{id:1}];
  const done=app.logout();
  assert.equal(requests[0].header.Authorization,'Bearer test');
  assert.equal(app.globalData.authToken,'');
  assert.equal(app.globalData.appointments.length,0);
  app.globalData.authToken='next';
  requests[0].success({statusCode:200,data:{ok:true}});
  await done;
  assert.equal(app.globalData.authToken,'next');
});
