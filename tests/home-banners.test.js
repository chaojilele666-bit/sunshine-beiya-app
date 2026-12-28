const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function setup(fail = false) {
  const writes = [], removed = [];
  const files = {
    readdir: o => o.success({ files: ['ygby-banner-abc-1.png', 'unrelated.png'] }),
    unlink: o => removed.push(o.filePath),
    writeFile(o) {
      assert.equal(o.encoding, 'base64');
      writes.push(o.data.length);
      if (fail) o.fail();
      else o.success();
    }
  };
  let page;
  const app = { globalData: {}, resolveImageForDisplay: async src => src };
  vm.runInNewContext(fs.readFileSync(require.resolve('../frontend/pages/home/home.js'), 'utf8'), {
    require: require('node:module').createRequire(require.resolve('../frontend/pages/home/home.js')),
    wx: { getFileSystemManager: () => files, env: { USER_DATA_PATH: 'wxfile://usr' } },
    getApp: () => app, Page: value => { page = value; }
  });
  page.setData = patch => Object.assign(page.data, patch);
  return { app, page, writes, removed };
}

test('V14 home reads refreshed company text and separates worker and customer banners',async()=>{
  const {app,page}=setup();
  app.globalData.banners=['找工作','找阿姨','发布需求','无跳转'].map((targetType,id)=>({
    id,targetType,image:'https://example.org/'+id+'.jpg'
  }));
  app.globalData.serviceModules=Array.from({length:6},(_,id)=>({id,moduleType:'service',title:String(id)}));
  for (const [role,ids] of [['customer',[1,2,3]],['ayi',[0,3]]]) {
    app.globalData.role=role;
    app.globalData.companyProfile={introduction:role};
    page.refreshPage();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(Array.from(page.data.companyBanners,b=>b.id),ids);
    assert.equal(page.data.companyProfile.introduction,role);
    assert.equal(page.data.serviceItems.length,5);
  }
});

test('clearing a logo takes precedence over a late image response',async()=>{
  const {app,page}=setup();
  let finish;
  app.resolveImageForDisplay=()=>new Promise(resolve=>{finish=resolve;});
  page.refreshCompanyLogo('old');
  page.refreshCompanyLogo('');
  finish('old');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(page.data.companyLogoDisplay,'');
});

test('three inline banners cross the render bridge as paths, keep ordering and reuse files', async t => {
  const { page, writes, removed } = setup();
  const input = [313388, 352796, 58180].map((size, id) => ({
    id, image: 'data:image/' + (id ? 'png' : 'jpeg') + ';base64,' + 'A'.repeat(size),
    sort: 3 - id, title: '资质', targetType: 'store', targetValue: '1'
  }));
  await page.refreshCompanyBanners(true, input);
  await page.refreshCompanyBanners(true, input);
  const rows = page.data.companyBanners;
  const bytes = Buffer.byteLength(JSON.stringify({ companyBanners: rows }));
  t.diagnostic('setData bytes: ' + bytes);
  assert.ok(bytes < 2048);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].id, 2);
  assert.equal(rows[0].imageMode, 'aspectFit');
  assert.equal(rows[0].targetValue, '1');
  assert.ok(rows.every(x => !x.image && x.displayImage.startsWith('wxfile://usr/')));
  assert.deepEqual(writes, [58180, 352796, 313388]);
  assert.deepEqual(removed, ['wxfile://usr/ygby-banner-abc-1.png']);
});

test('write failure retains one copy and stale results cannot restore hidden banners', async () => {
  const { page } = setup(true);
  const input = [{ id: 1, image: 'data:image/png;base64,AAAA' }, { id: 2, image: 'https://example.org/a.png' }];
  await page.refreshCompanyBanners(true, input);
  assert.equal(page.data.companyBanners[0].displayImage, input[0].image);
  assert.equal(page.data.companyBanners[1].displayImage, input[1].image);
  assert.ok(!page.data.companyBanners[0].image);
  const pending = page.refreshCompanyBanners(true, input);
  page.refreshCompanyBanners(false);
  await pending;
  assert.equal(page.data.companyBanners.length, 0);
});
