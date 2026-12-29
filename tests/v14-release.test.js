const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
function load(file, wx, app) {
  let value;
  const capture = v => {value = v;};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../frontend', file), 'utf8'), {
    wx, App:capture, Page:capture, getApp:()=>app,
    require:name=>name==='./config/network'?require('../frontend/config/network') : {}
  });
  return value;
}
for (const [version, platform, host] of [
  ['develop','devtools','http://localhost:5188'],
  ['develop','ios','https://api.ygbyservice.com'],
  ['trial','android','https://api.ygbyservice.com'],
  ['release','ios','https://api.ygbyservice.com']
]) {
  test('mock both login routes '+version+' '+platform, async () => {
    let req;
    const wx = {
      getAccountInfoSync:()=>({miniProgram:{envVersion:version}}),
      getDeviceInfo:()=>({platform}),
      login:o=>o.success({code:'temporary'}),
      request:o=>{req=o;o.success({statusCode:200,data:{token:'mock',user:{id:1,role:o.data.role}}});},
      removeTabBarBadge(){},setStorageSync(){},removeStorageSync(){}
    };
    const app=load('app.js',wx);
    for(const role of ['customer','ayi']) {
      app.globalData.role=role;
      await app.loginWithWechat();
      assert.equal(req.url,host+'/api/auth/wechat-login');
      assert.equal(req.data.code,'temporary');
      assert.equal(app.globalData.authUser.role,role);
      await app.loginWithWechatPhone('phone-ticket');
      assert.equal(req.url,host+'/api/auth/wechat-phone-login');
      assert.equal(req.data.loginCode,'temporary');
      assert.equal(req.data.phoneCode,'phone-ticket');
      assert.equal(app.globalData.authUser.role,role);
    }
    wx.request=o=>o.success({statusCode:400,data:{code:'WECHAT_CODE_FAILED'}});
    await assert.rejects(app.loginWithWechat(),/凭证验证失败/);
  });
}
test('phone platform failure is distinct from user denial',()=>{
  const page=load('pages/login/login.js',{});
  let msg;
  page.showError=e=>msg=e.message;
  page.loginWithPhone({detail:{errMsg:'getPhoneNumber:fail system error'}});
  assert.doesNotMatch(msg,/取消/);
  page.loginWithPhone({detail:{errMsg:'getPhoneNumber:fail user deny'}});
  assert.match(msg,/取消/);
});
test('store opens map or offers manual copy only after confirmation',()=>{
  let modal,point,copy;
  const page=load('pages/store-detail/store-detail.js',{
    showModal:o=>modal=o,openLocation:o=>point=o,setClipboardData:o=>copy=o.data
  });
  page.data.store={address:'测试地址',latitude:39.9,longitude:116.4};
  page.navigateStore();
  assert.equal(point.longitude,116.4);
  point.fail({errMsg:'fail'});
  assert.equal(copy,undefined);
  modal.success({confirm:true});
  assert.equal(copy,'测试地址');
  page.data.store={};
  page.navigateStore();
  assert.equal(modal.showCancel,false);
});

test('cancel does not copy, synchronous map failure still offers the address',()=>{
  let modal,copy;
  const wx={showModal:o=>modal=o,openLocation:o=>o.fail({errMsg:'cancel'}),setClipboardData:o=>copy=o.data};
  const page=load('pages/store-detail/store-detail.js',wx);
  page.data.store={address:'QA',latitude:39.9,longitude:116.4};
  page.navigateStore();
  assert.equal(modal,undefined);
  wx.openLocation=()=>{throw Error('unavailable')};
  page.navigateStore();
  assert.equal(copy,undefined);
  modal.success({confirm:true});
  assert.equal(copy,'QA');
});

test('auth storage restores the selected role and stays scoped to origin and version',async()=>{
  const storage=new Map();
  let platform='devtools',version='develop';
  const wx={
    getAccountInfoSync:()=>({miniProgram:{envVersion:version}}),
    getDeviceInfo:()=>({platform}),
    getStorageSync:k=>storage.get(k),setStorageSync:(k,v)=>storage.set(k,v),
    removeStorageSync:k=>storage.delete(k),removeTabBarBadge(){},
    request:o=>o.success({statusCode:200,data:{ok:true}})
  };
  function launch() {
    const app=load('app.js',wx);
    app.loadBackendData=()=>{};
    app.onLaunch();
    return app;
  }
  for(const role of ['customer','ayi']){
    const app=launch();
    app.globalData.role=role;
    app.saveAuth({token:'session-'+role,user:{id:1,role}},role);
    const restart=launch();
    assert.equal(restart.globalData.authUser.role,role);
    assert.equal(restart.globalData.authToken,'session-'+role);
    platform='ios';version='trial';
    assert.equal(launch().isLoggedIn(),false);
    platform='devtools';version='develop';
    await restart.logout();
    assert.equal(launch().isLoggedIn(),false);
  }
});
