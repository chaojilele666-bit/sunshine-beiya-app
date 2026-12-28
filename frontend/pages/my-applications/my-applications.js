const { displayRecord } = require('../../utils/time');

Page({
  data: {
    loading:true,
    applications: [],
    noApplications: true
  },

  onHide() {
    this.request = null;
    this.setData({loading:true,applications:[]});
  },

  async onShow() {
    const request = this.request = {};
    const app = getApp();
    if (!app.isLoggedIn()) {
      this.setData({
        loading:false, needLogin:true,
        applications: [],
        noApplications: true
      });
      return;
    }
    const token = app.globalData.authToken;
    this.setData({loading:true,applications:[],accountError:''});
    await app.loadMyRecords();
    if (this.request !== request) return;
    if (token !== app.globalData.authToken || !app.isLoggedIn()) return this.setData({loading:false,needLogin:true});
    const applications = app.globalData.accountError ? [] : app.globalData.applications || [];
    this.setData({
      loading:false, needLogin:false,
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
