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
  page.chooseMode({currentTarget:{dataset:{mode:'teachers'}}});
  assert.deepEqual(page.data.teachers.map(p=>p.id),[10,20]);
  page.updateQuery({detail:{value:'保洁'}});
  assert.deepEqual(page.data.teachers.map(p=>p.id),[20]);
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
