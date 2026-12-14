const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const { getNetworkConfig, imageUrl } = require('../../frontend/config/network');
const project = require('../../frontend/project.config.json');

function platform(envVersion, name = 'ios') {
  return {
    getAccountInfoSync: () => ({ miniProgram: { envVersion } }),
    getDeviceInfo: () => ({ platform: name })
  };
}

test('only the development simulator uses localhost', () => {
  const local = getNetworkConfig(platform('develop', 'devtools'));
  assert.equal(local.origin, 'http://localhost:5177');
  for (const api of [platform('develop'), platform('trial'), platform('release', 'devtools'),
    platform('trial', 'devtools'), platform('unknown', 'devtools'), {}]) {
    const config = getNetworkConfig(api);
    assert.equal(config.local, false);
    assert.match(config.origin, /^https:\/\/api\.ygbyservice\.com$/);
  }
  assert.equal(project.setting.urlCheck, true);
});

test('relative uploads and historical local URLs follow the public API origin', () => {
  const remote = getNetworkConfig(platform('release'));
  for (const prefix of ['', 'http://localhost:5177', 'http://127.0.0.1:5177']) {
    assert.equal(imageUrl(prefix + '/uploads/store.png', remote), remote.origin + '/uploads/store.png');
  }
  assert.equal(imageUrl('http://localhost:5177/other', remote), '');
  assert.equal(imageUrl('/assets/icon.svg', remote), '/assets/icon.svg');
  assert.equal(imageUrl('https://images.example.org/logo.png', remote), 'https://images.example.org/logo.png');
});

function loadApp(wx) {
  let app;
  const filename = path.resolve(__dirname, '../../frontend/app.js');
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    wx, App: (value) => { app = value; }, require: createRequire(filename), console: { info() {}, warn() {} }
  }, { filename });
  return app;
}

test('the mini program clears stale catalog data and refuses a 200 sample response', async () => {
  let response = { source: 'postgres', stores: [], ayis: [{ id: 1 }], demands: [], banners: [], serviceModules: [] };
  const app = loadApp({ ...platform('trial'), request: ({ success }) => success({ statusCode: 200, data: response }) });
  await app.loadBackendData();
  assert.equal(app.globalData.backendAyis.length, 1);
  response = { ...response, source: 'data-json-fallback', databaseUnavailable: true };
  await app.loadBackendData();
  assert.equal(app.globalData.backendReady, false);
  assert.equal(app.globalData.backendAyis.length, 0);
  assert.equal(app.globalData.ayis.length, 0);
});

test('late replies cannot restore a previous account and logout removes private history', async () => {
  const store = new Map();
  let reply;
  const app = loadApp({
    ...platform('release'), request: ({ success }) => { reply = success; },
    getStorageSync: (key) => store.get(key), setStorageSync: (key, value) => store.set(key, value),
    removeStorageSync: (key) => store.delete(key), removeTabBarBadge() {}
  });
  app.saveAuth({ token: 'first', user: { id: 1, role: 'customer' } });
  app.saveCustomerDemandAccess(123, 'private');
  const pending = app.loadMyRecords();
  app.clearAuth();
  app.saveAuth({ token: 'second', user: { id: 2, role: 'customer' } });
  reply({ statusCode: 200, data: { demands: [{ id: 123 }] } });
  await pending;
  assert.equal(app.globalData.demands.length, 0);
  assert.equal(app.findCustomerDemandAccess(123), undefined);
  const failed = app.addAppointment({});
  reply({ statusCode: 200, data: {} });
  await assert.rejects(failed);
  assert.equal(app.globalData.appointments.length, 0);
});
