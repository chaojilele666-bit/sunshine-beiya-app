const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { scheduleText, chooseSchedule } = require('../frontend/utils/schedule');

test('calendar and clock reject invalid and past values', () => {
  for (const [day, clock] of [['2001-01-01', ''], ['2099-02-29', ''], ['2099-01-01', '24:10'], ['abc', '']]) {
    assert.equal(scheduleText({ day, clock }), '');
  }
  assert.equal(scheduleText({ day: '2099-01-01', clock: '' }), '2099-01-01');
  assert.equal(scheduleText({ flexible: '尽快上户' }, false), '');
  const page = { data: {day: '2099-01-01', clock: '10:00'}, setData(x) {Object.assign(this.data, x);} };
  chooseSchedule.call(page, {currentTarget:{dataset:{part:'flexible', label:'尽快上户'}}});
  assert.equal(page.data.day, '');
  assert.equal(page.data.clock, '');
  assert.equal(scheduleText(page.data, true), '尽快上户');
});

for (const name of ['demand', 'booking']) {
  test(name + ' submits the existing contract only after valid contact and schedule', () => {
    const file = require.resolve('../frontend/pages/' + name + '/' + name + '.js');
    let page;
    const sent = [];
    const send = body => { sent.push(body); return new Promise(() => {}); };
    const app = { isLoggedIn: () => true, addDemand: send, addAppointment: send };
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
      require: require('node:module').createRequire(file), Page: x => { page = x; },
      getApp: () => app, wx: {showToast() {}, showLoading() {}}
    });
    page.setData = x => Object.assign(page.data, x);
    const submit = () => name === 'demand' ? page.submitDemand() : page.submitBooking();
    page.setData({ ayi: {id: 7}, serviceTypes: ['月嫂'] });
    Object.assign(page.data.form, {name: ' 测试 ', phone:'13800000000', address:'测试'});
    submit();
    page.setData({day: '2099-01-01', clock:'09:30'});
    page.data.form.name = ' ';
    submit();
    page.data.form.name = ' 测试 ';
    page.data.form.address = ' ';
    submit();
    assert.equal(sent.length, 0);
    page.data.form.address = ' 测试地址 ';
    submit();
    submit();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].customerName, '测试');
    assert.equal(sent[0].address, '测试地址');
    assert.equal(sent[0][name === 'demand' ? 'startTime' : 'date'], '2099-01-01 09:30');
  });
}
