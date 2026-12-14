function readImage(filePath) {
  return new Promise((resolve, reject) => {
    wx.getFileSystemManager().readFile({
      filePath,
      encoding: 'base64',
      success: (result) => resolve(result.data),
      fail: () => reject(new Error('图片已失效，请重新选择'))
    });
  });
}

Page({
  data: {
    loading: true,
    enabled: false,
    ready: false,
    sending: false,
    selected: {},
    types: [
      { key: 'idCard', label: '身份证', purpose: '用于身份核验' },
      { key: 'healthCert', label: '健康证', purpose: '用于健康资料审核' },
      { key: 'skillCert', label: '技能证书', purpose: '用于服务资质审核' }
    ]
  },

  async onShow() {
    const app = getApp();
    await app.loadMyRecords();
    const profile = app.globalData.ayiProfile;
    if (this.profileId !== (profile && profile.id)) {
      this.profileId = profile && profile.id;
      this.paths = {};
      this.setData({ selected: {} });
    }
    this.setData({
      loading: false,
      ready: Boolean(profile),
      enabled: app.globalData.certUploadEnabled && !app.globalData.accountError
    });
  },

  goStores() {
    wx.switchTab({ url: '/pages/stores/stores' });
  },

  goProfile() {
    wx.navigateTo({ url: '/pages/ayi-profile/ayi-profile' });
  },

  chooseCert(event) {
    const type = event.currentTarget.dataset.type;
    if (!this.data.enabled || !this.profileId || this.data.sending) return;
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: ['album', 'camera'],
      success: (result) => {
        const file = result.tempFiles[0];
        if (file.size > 1024 * 1024) {
          wx.showToast({ title: '请使用小于1MB的图片', icon: 'none' });
          return;
        }
        this.paths[type] = file.path;
        this.setData({ [`selected.${type}`]: true });
      },
      fail: (err) => {
        if (!/cancel/.test(err.errMsg || '')) wx.showToast({ title: '无法选择图片，请检查授权', icon: 'none' });
      }
    });
  },

  saveCerts() {
    if (this.data.sending) return;
    const keys = Object.keys(this.paths || {});
    if (!keys.length) return wx.showToast({ title: '请先选择证件图片', icon: 'none' });
    wx.showModal({
      title: '确认证件提交',
      content: `您选择了 ${keys.length} 张图片，将交由阳光北亚授权工作人员核验。也可以取消并联系门店线下核验。`,
      confirmText: '确认提交',
      success: (result) => { if (result.confirm) this.sendImages(keys); }
    });
  },

  async sendImages(keys) {
    const app = getApp();
    if (this.data.sending || !this.data.enabled || !this.profileId) return;
    this.setData({ sending: true });
    try {
      const payload = {};
      for (const key of keys) payload[key] = await readImage(this.paths[key]);
      if (!app.globalData.ayiProfile || app.globalData.ayiProfile.id !== this.profileId) throw new Error('请重新登录');
      const result = await app.submitRecord('ayi-certificates', payload);
      if (!result.received || !keys.every((key) => result.received.includes(key))) throw new Error('未收到完整确认');
      app.globalData.ayiProfile.status = result.status;
      this.paths = {};
      this.setData({ selected: {} });
      wx.showToast({ title: '已提交审核', icon: 'success' });
    } catch (error) {
      wx.showToast({ title: error.message || '提交失败，请重试', icon: 'none' });
    } finally {
      this.setData({ sending: false });
    }
  }
});
