Page({
  data: {
    serviceTypes: [],
    serviceIndex: 0,
    serviceText: '请选择服务类型',
    liveOptions: ['可住家', '不住家', '均可'],
    liveIndex: 2,
    liveText: '均可',
    form: {
      name: '',
      phone: '',
      age: '',
      hometown: '',
      experience: '',
      salary: '',
      availableTime: '',
      skills: '',
      intro: ''
    }
  },

  onLoad() {
    this.emptyForm = {...this.data.form};
    this.owner = getApp().globalData.authUser?.id;
    this.loadProfile();
    this.edited = false;
  },

  onShow() {
    const app = getApp();
    if (this.owner !== app.globalData.authUser?.id) {
      const signedIn = this.owner == null && app.globalData.authUser?.role === 'ayi';
      this.owner = app.globalData.authUser?.id;
      if (signedIn && this.edited) {
        this.refreshServiceTypes();
        app.loadBackendData().then(()=>this.refreshServiceTypes());
        return;
      }
      this.edited = false;
      this.setData({form:{...this.emptyForm},serviceIndex:0,serviceText:'请选择服务类型',liveIndex:2,liveText:'均可'});
    }
    this.refreshServiceTypes();
    this.setData({publicFace:null});
    app.loadBackendData().then(() => {
      const profile=app.globalData.ayiProfile;
      this.setData({publicFace:profile && app.globalData.ayis.find(a=>a.id===profile.id) || null});
      if (!this.edited) this.loadProfile();
      else this.refreshServiceTypes();
    });
  },

  loadProfile() {
    const profile = getApp().globalData.ayiProfile;
    this.refreshServiceTypes(profile ? profile.serviceType : '');
    if (!profile) return;

    const serviceIndex = Math.max(0, this.data.serviceTypes.indexOf(profile.serviceType));
    const liveIndex = Math.max(0, this.data.liveOptions.indexOf(profile.liveType));
    this.setData({
      serviceIndex,
      serviceText: this.data.serviceTypes[serviceIndex],
      liveIndex,
      liveText: this.data.liveOptions[liveIndex],
      form: {
        name: profile.name || '',
        phone: profile.phone || '',
        age: profile.age || '',
        hometown: profile.hometown || '',
        experience: profile.experience === 0 ? '0' : profile.experience || '',
        salary: profile.salary || '',
        availableTime: profile.availableTime || '',
        skills: Array.isArray(profile.skills) ? profile.skills.join('、') : profile.skills || '',
        intro: profile.intro || ''
      }
    });
  },

  refreshServiceTypes(currentValue) {
    const app = getApp();
    const previous = currentValue || (this.data.serviceText === '请选择服务类型' ? '' : this.data.serviceText);
    const serviceTypes = app.getServiceTypeNames(previous);
    const serviceIndex = Math.max(0, serviceTypes.indexOf(previous));
    this.setData({
      serviceTypes,
      serviceIndex,
      serviceText: serviceTypes[serviceIndex] || '请选择服务类型'
    });
  },

  chooseService(event) {
    this.edited = true;
    const serviceIndex = Number(event.detail.value);
    this.setData({
      serviceIndex,
      serviceText: this.data.serviceTypes[serviceIndex]
    });
  },

  chooseLive(event) {
    this.edited = true;
    const liveIndex = Number(event.detail.value);
    this.setData({
      liveIndex,
      liveText: this.data.liveOptions[liveIndex]
    });
  },

  updateField(event) {
    this.edited = true;
    const field = event.currentTarget.dataset.field;
    const form = this.data.form;
    form[field] = event.detail.value;
    this.setData({ form });
  },

  submitProfile() {
    const app = getApp();
    if (!app.isLoggedIn()) {
      app.requireLogin().catch(() => {});
      return;
    }
    const { form, serviceTypes, serviceIndex, liveOptions, liveIndex } = this.data;
    const serviceType = serviceTypes[serviceIndex];
    if (!form.name.trim() || !form.phone || !form.age || !form.experience || !serviceType) {
      wx.showToast({
        title: '请完善必填资料',
        icon: 'none'
      });
      return;
    }

    const profile = Object.assign({}, form, {
      name:form.name.trim(), phone:form.phone.trim(),
      serviceType,
      liveType: liveOptions[liveIndex]
    });
    if (!/^1[3-9]\d{9}$/.test(String(form.phone || '').trim())) {
      wx.showToast({ title: '请填写正确的11位手机号', icon: 'none' });
      return;
    }
    if (this.submitting) return;
    this.submitting = true;
    wx.showLoading({ title: '提交中', mask: true });
    app.saveAyiProfile(profile).then(() => {
      wx.hideLoading();
      wx.showToast({
        title: '资料已提交审核',
        icon: 'success'
      });

      setTimeout(() => {
        wx.navigateBack();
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
