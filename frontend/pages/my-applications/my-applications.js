const { displayRecord } = require('../../utils/time');

Page({
  data: {
    applications: [],
    noApplications: true
  },

  async onShow() {
    const app = getApp();
    if (!app.isLoggedIn()) {
      this.setData({
        needLogin:true,
        applications: [],
        noApplications: true
      });
      return;
    }
    await app.loadMyRecords();
    const applications = app.globalData.applications || [];
    this.setData({
      needLogin:false,
      applications: applications.map(displayRecord),
      accountError: app.globalData.accountError,
      noApplications: applications.length === 0
    });
  },

  goLogin() { getApp().requireLogin().catch(()=>{}); },
  goHall() {
    wx.switchTab({
      url: '/pages/service/service'
    });
  }
});
