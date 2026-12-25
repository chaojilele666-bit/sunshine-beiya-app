const { scheduleData, chooseSchedule, scheduleText } = require('../../utils/schedule');

Page({
  chooseSchedule,
  data: {
    ...scheduleData(),
    ayi: null,
    notFound: false,
    backendError: '',
    form: {
      name: '',
      phone: '',
      address: '',
      note: ''
    }
  },

  onLoad(options) {
    this.ayiId = options.id;
  },

  async onShow() {
    const app = getApp();
    if (!app.globalData.backendReady) await app.loadBackendData();
    else await app.loadCatalog({force:true});
    const allAyis = app.globalData.ayis || [];
    const id = this.ayiId;
    const ayi = allAyis.find((item) => id && String(item.id) === String(id)) || null;
    this.setData({
      ayi,
      notFound: !ayi,
      backendError: app.globalData.backendError || ''
    });
  },

  updateField(event) {
    const field = event.currentTarget.dataset.field;
    const form = this.data.form;
    form[field] = event.detail.value;
    this.setData({ form });
  },

  submitBooking() {
    const app = getApp();
    if (!app.isLoggedIn()) {
      app.requireLogin().catch(() => {});
      return;
    }
    const { ayi } = this.data;
    if (!ayi || ayi.recommendable === false) {
      return wx.showToast({title:'当前暂不可预约',icon:'none'});
    }
    const form = Object.assign({}, this.data.form);
    for (const field of ['name', 'address', 'phone']) form[field] = form[field].trim();
    form.date = scheduleText(this.data, false);
    if (!form.date) {
      this.setData({ today: scheduleData().today });
      wx.showToast({ title: '请选择未过期的日期或时间', icon: 'none' });
      return;
    }
    if (!form.name || !form.phone || !form.date || !form.address) {
      wx.showToast({
        title: '请完善预约信息',
        icon: 'none'
      });
      return;
    }

    if (!/^1[3-9]\d{9}$/.test(String(form.phone || '').trim())) {
      wx.showToast({ title: '请填写正确的11位手机号', icon: 'none' });
      return;
    }
    if (this.submitting) return;
    this.submitting = true;
    wx.showLoading({ title: '提交中', mask: true });
    app.addAppointment(Object.assign({
      ayiId: ayi.id,
      ayiName: ayi.name,
      role: ayi.role || ayi.serviceType,
      serviceType: ayi.role || ayi.serviceType,
      customerName: form.name
    }, form)).then(() => {
      wx.hideLoading();
      wx.showToast({
        title: '预约已提交',
        icon: 'success'
      });

      setTimeout(() => {
        wx.switchTab({
          url: '/pages/mine/mine'
        });
      }, 700);
    }).catch((error) => {
      this.submitting = false;
      wx.hideLoading();
      wx.showToast({
        title: error.message || '服务暂时不可用，请稍后重试',
        icon: 'none'
      });
    });
  }
});
