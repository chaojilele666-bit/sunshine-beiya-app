const { displayRecord } = require('../../utils/time');

Page({
  data: {
    applications: [],
    noApplications: true
  },

  async onShow() {
    const app = getApp();
    if (!app.isLoggedIn()) {
      app.requireLogin().catch(() => {});
      this.setData({
        applications: [],
        noApplications: true
      });
      return;
    }
    await app.loadMyRecords();
    const applications = app.globalData.applications || [];
    this.setData({
      applications: applications.map(displayRecord),
      accountError: app.globalData.accountError,
      noApplications: applications.length === 0
    });
  },

  goHall() {
    wx.switchTab({
      url: '/pages/service/service'
    });
  }
});
