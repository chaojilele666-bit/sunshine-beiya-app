Page({
  data: {
    ayi: null,
    notFound: false,
    backendError: ''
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

  callService() {
    const phoneNumber = getApp().globalData.companyProfile?.customerServicePhone;
    if (phoneNumber) wx.makePhoneCall({ phoneNumber });
    else wx.showToast({ title: '总部暂未配置咨询电话', icon: 'none' });
  },

  goBooking() {
    if (!this.data.ayi || this.data.ayi.recommendable === false) return;
    wx.navigateTo({
      url: `/pages/booking/booking?id=${this.data.ayi.id}`
    });
  }
});
