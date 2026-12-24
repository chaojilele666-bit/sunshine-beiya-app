const test = require('node:test');
const assert = require('node:assert/strict');
const {imageUrl,getNetworkConfig} = require('../frontend/config/network');

test('store detail resolves authorized team and gallery photos in devtools', async t => {
  const config = getNetworkConfig({
    getAccountInfoSync: () => ({miniProgram:{envVersion:'develop'}}),
    getDeviceInfo: () => ({platform:'devtools'})
  });
  const photo = 'http://127.0.0.1:5188/api/registration-photo/1/1/2';
  const expected = 'http://localhost:5188/api/registration-photo/1/1/2';
  assert.equal(imageUrl(photo, config), expected);
  assert.equal(imageUrl('http://example.org/api/registration-photo/1/1/2', config), '');
  let page;
  global.Page = value => { page = value; };
  global.getApp = () => ({
    loadBackendData: async () => {},
    globalData: {backendStores:[{id:1, team:[{photo}], gallery:[photo]}]},
    resolveImageForDisplay: async src => imageUrl(src,config)
  });
  t.after(() => {
    delete global.Page;
    delete global.getApp;
  });
  require('../frontend/pages/store-detail/store-detail');
  page.data.storeId = '1';
  page.setData = values => Object.assign(page.data,values);
  await page.loadStoreDetail();
  assert.equal(page.data.store.team[0].photo, expected);
  assert.equal(page.data.store.gallery[0], expected);
});
