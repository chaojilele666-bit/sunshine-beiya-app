Page({
  data: {
    ayi: null,
    notFound: false,
    backendError: ''
  },

  async onLoad(options) {
    const app = getApp();
    if (!app.globalData.backendReady) await app.loadBackendData();
    const allAyis = app.globalData.ayis || [];
    const id = options.id;
    const ayi = allAyis.find((item) => id && String(item.id) === String(id)) || null;
    this.setData({
      ayi,
      notFound: !ayi,
      backendError: app.globalData.backendError || ''
    });
  },

  callService() {
    const phoneNumber = getApp().globalData.companyProfile.customerServicePhone;
    if (phoneNumber) wx.makePhoneCall({ phoneNumber });
    else wx.showToast({ title: '请在门店页联系顾问', icon: 'none' });
  },

  goBooking() {
    wx.navigateTo({
      url: `/pages/booking/booking?id=${this.data.ayi.id}`
    });
  }
});
