const { formatTime } = require('./time');

function scheduleData() {
  return { today: formatTime(Date.now()).slice(0, 10), day: '', clock: '', flexible: '' };
}

function chooseSchedule(event) {
  const key = event.currentTarget.dataset.part;
  if (key === 'day') this.setData({ day: event.detail.value, clock: '', flexible: '' });
  if (key === 'clock' && this.data.day) this.setData({ clock: event.detail.value });
  if (key === 'flexible') this.setData({ ...scheduleData(), flexible: event.currentTarget.dataset.label });
  if (key === 'reset') this.setData(scheduleData());
}

function scheduleText({ day, clock, flexible }, allowFlexible) {
  if (allowFlexible && ['尽快上户', '时间可协商'].includes(flexible)) return flexible;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (clock && !/^([01]\d|2[0-3]):[0-5]\d$/.test(clock))) return '';
  const value = day + (clock ? ' ' + clock : '');
  const now = formatTime(Date.now());
  const instant = Date.parse(day + 'T' + (clock || '00:00') + ':00+08:00');
  if (!Number.isFinite(instant) || formatTime(instant).slice(0, 10) !== day) return '';
  return value < now.slice(0, value.length) ? '' : value;
}

module.exports = { scheduleData, chooseSchedule, scheduleText };
