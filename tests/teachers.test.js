const test = require('node:test');
const assert = require('node:assert/strict');

function loadPage(name,context,app,wx) {
  let page;
  global.Page = value => { page=value; };
  global.getApp = () => app;
  global.wx = wx;
  const path = require.resolve('../frontend/pages/'+name+'/'+name);
  delete require.cache[path];
  require(path);
  page.setData = (values,next) => {
    Object.assign(page.data,values);
    if (next) next.call(page);
  };
  context.after(()=>{
    delete global.Page;
    delete global.getApp;
    delete global.wx;
    delete require.cache[path];
  });
  return page;
}

test('distance sort keeps missing coordinates last and searches teacher skills', t=>{
  const page = loadPage('stores',t,{globalData:{}},{
    getLocation:({success})=>success({latitude:39.9,longitude:116.4})
  });
  page.data.stores = [
    {id:3,team:[]},
    {id:2,latitude:39,longitude:116,team:[{id:20,skills:'保洁'}]},
    {id:1,latitude:39.91,longitude:116.4,team:[{id:10,skills:'育儿'}]}
  ];
  page.locate();
  assert.deepEqual(page.data.visibleStores.map(s=>s.id),[1,2,3]);
  assert.equal(page.data.visibleStores[2].distanceText,'');
  wx.getLocation = ({type,fail})=>{assert.equal(type,'gcj02');fail();};
  wx.showToast = ()=>{};
  page.locate();
  assert.deepEqual(page.data.visibleStores.map(s=>s.id),[3,2,1]);
  assert.ok(page.data.visibleStores.every(s=>!s.distanceText));
  page.updateQuery({detail:{value:'保洁'}});
  assert.deepEqual(page.data.visibleStores.map(p=>p.id),[2]);
});

test('teacher contact only dials the headquarters response and keeps intent on consultation', async t=>{
  const requests = [];
  const app = {
    isLoggedIn:()=>true,
    globalData:{companyProfile:{customerServicePhone:'4000000000'},authUser:{role:'customer'}},
    requestBackend:async (...args)=>{requests.push(args);return {phone:'4000000001'};}
  };
  let number,route;
  const page = loadPage('teacher',t,app,{
    makePhoneCall:args=>{number=args.phoneNumber;},
    navigateTo:args=>{route=args.url;},
    showToast:()=>{}
  });
  page.onLoad({id:'7'});
  page.data.person={id:7};
  const tap = action=>page.contact({currentTarget:{dataset:{action}}});
  await tap('call');
  assert.equal(number,'4000000001');
  assert.deepEqual(requests,[['miniprogram/teacher-call','POST',{teacherId:7}]]);
  await tap('consult');
  assert.equal(route,'/pages/demand/demand?teacherId=7');
  app.globalData.companyProfile.customerServicePhone='';
  await tap('call');
  assert.equal(requests.length,1);
});

test('store gallery zoom, manager priority, featured booking and HQ phone', async t=>{
  const calls = [];
  const app = {loadBackendData:async()=>{},resolveImageForDisplay:async value=>value,
    globalData:{companyProfile:{customerServicePhone:'010-12345678'},
      backendStores:[{id:8,image:'a',gallery:['b'],phone:'private',team:[{id:1},{id:2,manager:true}]}],
      ayis:[{id:5,featured:true,storeId:8,status:'approved'},{id:6,featured:false,storeId:8,status:'approved'},
        {id:7,featured:true,storeId:9,status:'approved'}]}};
  const page=loadPage('store-detail',t,app,{
    navigateTo:o=>calls.push(o.url),makePhoneCall:o=>calls.push(o.phoneNumber),previewImage:o=>calls.push(o)
  });
  page.onLoad({id:8});
  await page.loadStoreDetail();
  assert.deepEqual(page.data.store.team.map(t=>t.id),[2,1]);
  assert.deepEqual(page.data.featuredAyis.map(a=>a.id),[5]);
  page.stepSlide({currentTarget:{dataset:{step:-1}}});
  assert.equal(page.data.slide,1);
  page.stepSlide({currentTarget:{dataset:{step:1}}});
  assert.equal(page.data.slide,0);
  page.togglePlay();
  assert.equal(page.data.playing,false);
  page.toggleIntro();
  assert.equal(page.data.expanded,false);
  page.zoom({currentTarget:{dataset:{index:1}}});
  const event={currentTarget:{dataset:{id:5}}};
  page.goAyiDetail(event);
  page.bookAyi(event);
  page.callStore();
  assert.deepEqual(calls,[{urls:['a','b'],current:'b'},'/pages/ayi-detail/ayi-detail?id=5',
    '/pages/booking/booking?id=5','01012345678']);
});

test('directory groups real avatars with the manager first and links to the selected team', async t=>{
  const store={id:4,name:'A',district:'东城区',tags:['家政'],image:'cover',team:[
    {id:1,display:'T',photo:'portrait'},{id:2,manager:true,display:'M',photo:'manager'}
  ]};
  const app={globalData:{backendStores:[store,{id:5,district:'朝阳区'}]},
    resolveImageForDisplay:async src=>'resolved-'+src};
  let url;
  const page=loadPage('stores',t,app,{navigateTo:o=>{url=o.url;}});
  await page.refreshStores();
  page.updateQuery({detail:{value:'家政'}});
  assert.deepEqual(page.data.visibleStores.map(s=>s.id),[4]);
  page.updateQuery({detail:{value:''}});
  page.toggleDistricts();
  page.chooseDistrict({currentTarget:{dataset:{district:'东城区'}}});
  assert.equal(page.data.menuOpen,false);
  assert.equal(page.data.visibleStores.length,1);
  const [card]=page.data.visibleStores;
  assert.equal(card.managerName,'M');
  assert.equal(card.displayImage,'resolved-cover');
  assert.deepEqual(card.avatars.map(a=>a.src),['resolved-manager','resolved-portrait']);
  page.showStore({currentTarget:{dataset:{id:card.id,team:true}}});
  assert.equal(url,'/pages/store-detail/store-detail?id=4&section=team');
});

test('service search, salary sorting, availability and reset handle incomplete cards',t=>{
  const page=loadPage('service',t,{globalData:{}},{});
  page.data.ayis=[{id:1,hometown:null,salary:'面议'},{id:2,name:'陈阿姨',salary:'9,000/月',recommendable:true},
    {id:3,skills:['保洁'],salary:'6000-8000/月',recommendable:false}];
  const select=key=>page.showFilter({currentTarget:{dataset:{key}}});
  const ids=()=>page.data.visibleAyis.map(row=>row.id);
  select('salary');
  assert.deepEqual(ids(),[3,2,1]);
  select('salary');
  assert.deepEqual(ids(),[2,3,1]);
  select('available');
  assert.deepEqual(ids(),[2]);
  select('reset');
  page.updateQuery({detail:{value:'保洁'}});
  assert.deepEqual(ids(),[3]);
});

test('message tabs ignore stale responses and merge pages without duplicate rows',async t=>{
  const pending=[];
  const app={isLoggedIn:()=>true,fetchUnreadCount(){},fetchNotifications:()=>new Promise(done=>pending.push(done))};
  const page=loadPage('messages',t,app,{});
  page.onShow();
  page.switchCategory({currentTarget:{dataset:{key:'unread'}}});
  pending[1]({items:[{id:2}],total:2});
  pending[0]({items:[{id:1}],total:1});
  await new Promise(r=>setImmediate(r));
  const next=page.loadMore();
  pending[2]({items:[{id:2},{id:3}],total:2});
  await next;
  assert.deepEqual(page.data.messages.map(m=>m.id),[2,3]);
});

test('navigation uses the selected point and phone refresh avoids stale contact details', async t=>{
  const app={globalData:{companyProfile:{customerServicePhone:'01012345678'}},
    async loadCatalog(options) {
      assert.equal(options.force,true);
      this.globalData.companyProfile.customerServicePhone='01087654321';
    }};
  let dial,point,missing;
  const page=loadPage('store-detail',t,app,{makePhoneCall:o=>dial=o.phoneNumber,
    openLocation:o=>point=o,showModal:()=>missing=true});
  page.data.store={latitude:'39.111111',longitude:'116.222222'};
  page.navigateStore();
  assert.equal(point.latitude,39.111111);
  assert.equal(point.longitude,116.222222);
  page.data.store.latitude=null;
  page.navigateStore();
  assert.ok(missing);
  await page.callStore();
  assert.equal(dial,'01087654321');
});

test('returning to stores respects revoked location and ignores late fixes', t=>{
  let allowed=true;
  const requests=[];
  const page=loadPage('stores',t,{globalData:{}},{
    getLocation: options=>requests.push(options),
    getSetting: ({success})=>success({authSetting:{'scope.userLocation':allowed}})
  });
  page.data.stores=[{id:1,latitude:39,longitude:116},{id:2,latitude:40,longitude:116}];
  page.refreshLocation();
  requests[0].success({latitude:40,longitude:116});
  assert.equal(page.data.visibleStores[0].id,2);
  page.onHide();
  page.refreshLocation();
  requests[1].success({latitude:39,longitude:116});
  assert.equal(page.data.visibleStores[0].id,1);
  page.locate();
  page.onHide();
  allowed=false;
  page.refreshLocation();
  requests[2].success({latitude:40,longitude:116});
  assert.equal(requests.length,3);
  assert.equal(page.data.visibleStores.length,2);
  assert.ok(page.data.visibleStores.every(s=>!s.distanceText));
});

test('manual location choice sorts stores and is not overwritten when returning to the page', async t=>{
  const requests=[];
  let choose;
  const toasts=[];
  const app={
    globalData:{},
    loadBackendData:async()=>{},
    async loadCatalog(){}
  };
  const page=loadPage('stores',t,app,{
    getLocation: options=>requests.push(options),
    getSetting: ({success})=>success({authSetting:{'scope.userLocation':true}}),
    chooseLocation: options=>{choose=options;},
    showToast: options=>toasts.push(options.title)
  });
  page.refreshStores=async()=>{};
  page.data.stores=[
    {id:1,latitude:39.883134,longitude:116.459304,team:[]},
    {id:2,latitude:39.950844,longitude:116.409920,team:[]}
  ];
  page.locate();
  assert.equal(requests.length,1);
  requests[0].success({latitude:39.883134,longitude:116.459304});
  assert.deepEqual(page.data.visibleStores.map(s=>s.id),[1,2]);
  page.chooseLocationFromMap();
  assert.equal(choose.latitude,39.883134);
  assert.equal(choose.longitude,116.459304);
  page.onHide();
  choose.success({latitude:39.950844,longitude:116.409920,name:'安定门',address:'北京安定门'});
  await page.onShow();
  assert.equal(requests.length,1,'returning from the picker must not replace the chosen location');
  assert.deepEqual(page.data.visibleStores.map(s=>s.id),[2,1]);
  assert.equal(page.manualLocation.name,'安定门');
  assert.ok(toasts.some(title=>title==='已按所选位置排序'));
});

test('reading a message is single-flight and cannot navigate after account change',async t=>{
  let finish,calls=0,opened=0;
  const app={globalData:{authToken:'first'},fetchUnreadCount(){},markNotificationRead(){
    calls++;
    return new Promise(resolve=>{finish=resolve;});
  }};
  const page=loadPage('messages',t,app,{navigateTo(){opened++;}});
  page.data.messages=[{id:1,pagePath:'/pages/ayi-profile/ayi-profile'}];
  const tap=()=>page.openMessage({currentTarget:{dataset:{id:1}}});
  const pending=tap();
  await tap();
  app.globalData.authToken='second';
  finish();
  await pending;
  assert.equal(calls,1);
  assert.equal(opened,0);
});

test('application history never renders previous account rows during reload or failure',async t=>{
  const app={isLoggedIn:()=>true,globalData:{authToken:'one',applications:[{id:1}]},
    async loadMyRecords(){this.globalData.accountError='offline';}};
  const page=loadPage('my-applications',t,app,{});
  page.data.applications=[{id:2}];
  const result=page.onShow();
  assert.deepEqual(page.data.applications,[]);
  await result;
  assert.deepEqual(page.data.applications,[]);
  assert.equal(page.data.loading,false);
  assert.equal(page.data.accountError,'offline');
});

test('worker lists exclude malformed job labels but allow normal flexible dates',()=>{
  const valid=require('../frontend/utils/job-display');
  assert.equal(valid({serviceType:' 123 '}),false);
  assert.equal(valid({serviceType:'家政',startTime:'11'}),false);
  assert.equal(valid({serviceType:'家政',startTime:'可协商'}),true);
  assert.equal(valid({serviceType:'家政',startTime:'2026-12-30'}),true);
});

test('booking resolves loading on failure and a retry uses the current profile',async t=>{
  const app={globalData:{backendReady:true},loadCatalog:async()=>{throw Error('offline');}};
  const page=loadPage('booking',t,app,{});
  page.onLoad({id:'9'});
  await page.onShow();
  assert.equal(page.data.loading,false);
  assert.ok(page.data.backendError);
  app.loadCatalog=async()=>{app.globalData.ayis=[{id:9}];};
  await page.onShow();
  assert.equal(page.data.ayi.id,9);
  assert.equal(page.data.backendError,'');
});
