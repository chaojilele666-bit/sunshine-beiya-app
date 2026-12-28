const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'../frontend',file),'utf8');
test('both home roles keep management in Mine and the company panel before recommendations',()=>{
  const view=read('pages/home/home.wxml').split('<block wx:if="{{isCustomer || isAyi}}">')[1];
  assert.doesNotMatch(view,/goProfile|goCerts|goMessages|审核提醒/);
  const order=['brand-line','carousel','找阿姨','class="services"','intro-panel','今日推荐','服务流程与保障'].map(key=>view.indexOf(key));
  assert(order.every((v,i)=>v>=0 && (!i || order[i-1]<v)));
  assert.match(view,/companyProfile.introduction/);
  assert.match(view,/goApplications/);
});
test('registered screens resolve templates, styles and direct event handlers',()=>{
  for (const page of JSON.parse(read('app.json')).pages) {
    const js=read(page+'.js');
    assert.ok(read(page+'.wxss').length);
    for (const [,handler] of read(page+'.wxml').matchAll(/(?:bind|catch):?[a-z]+="(\w+)"/g)) {
      assert.ok(new RegExp('\\b'+handler+'\\b').test(js),page+' missing '+handler);
    }
  }
});
