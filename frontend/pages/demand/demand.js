const { scheduleData, chooseSchedule, scheduleText } = require('../../utils/schedule');

Page({
  chooseSchedule,
  data: {
    ...scheduleData(),
    serviceTypes: [],
    serviceIndex: 0,
    serviceText: '请选择服务类型',
    form: {
      name: '',
      phone: '',
      city: '',
      address: '',
      familyInfo: '',
      budget: '',
      note: ''
    }
  },

  onLoad(options) {
    this.teacherId = Number(options?.teacherId) || null;
  },

  onShow() {
    const app = getApp();
    this.refreshServiceTypes();
    app.loadBackendData().then(() => {
      this.refreshServiceTypes();
    });
  },

  refreshServiceTypes() {
    const app = getApp();
    if (!this.cityTouched && app.globalData.companyProfile?.defaultCity) {
      this.setData({'form.city':app.globalData.companyProfile.defaultCity});
    }
    const previous = this.data.serviceText === '请选择服务类型' ? '' : this.data.serviceText;
    const serviceTypes = app.getServiceTypeNames(previous);
    const serviceIndex = Math.max(0, serviceTypes.indexOf(previous));
    this.setData({
      serviceTypes,
      serviceIndex,
      serviceText: serviceTypes[serviceIndex] || '请选择服务类型'
    });
  },

  chooseService(event) {
    const serviceIndex = Number(event.detail.value);
    this.setData({
      serviceIndex,
      serviceText: this.data.serviceTypes[serviceIndex]
    });
  },

  updateField(event) {
    const field = event.currentTarget.dataset.field;
    if (field === 'city') this.cityTouched = true;
    const form = this.data.form;
    form[field] = event.detail.value;
    this.setData({ form });
  },

  submitDemand() {
    const app = getApp();
    if (!app.isLoggedIn()) {
      app.requireLogin().catch(() => {});
      return;
    }
    const { serviceTypes, serviceIndex } = this.data;
    const serviceType = serviceTypes[serviceIndex];
    const form = Object.assign({}, this.data.form);
    for (const field of ['name', 'address', 'phone']) form[field] = form[field].trim();
    form.startTime = scheduleText(this.data, true);
    if (!form.startTime) {
      this.setData({ today: scheduleData().today });
      wx.showToast({ title: '请选择未过期的日期或时间', icon: 'none' });
      return;
    }
    if (!form.name || !form.phone || !form.address || !form.startTime || !serviceType) {
      wx.showToast({
        title: '请完善必填信息',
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
    app.addDemand(Object.assign({
      ...(this.teacherId ? {teacherId:this.teacherId} : {}),
      customerName: form.name,
      serviceType,
      area: form.address,
      showToAyi: true
    }, form)).then((result) => {
      wx.hideLoading();
      wx.showToast({
        title: '需求已提交',
        icon: 'success'
      });
      setTimeout(() => {
        wx.redirectTo({
          url: `/pages/demand-detail/demand-detail?id=${result.demandId}`
        });
      }, 700);
    }).catch((error) => {
      this.submitting = false;
      wx.hideLoading();
      if (error && error.code === 'LOGIN_REQUIRED') return;
      wx.showToast({
        title: error.message || '提交失败，请稍后重试',
        icon: 'none',
        duration: 3000
      });
    });
  }
});
