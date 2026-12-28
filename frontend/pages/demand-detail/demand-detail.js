const { displayRecord } = require('../../utils/time');

Page({
  data: {
    demandId: '',
    demand: null,
    matches: [],
    noMatches: true,
    loading: true,
    error: ''
  },

  onLoad(options) {
    this.setData({demandId:options.id || options.demandId || ''});
  },

  onShow() {
    this.loadDemand();
  },

  loadDemand() {
    const { demandId } = this.data;
    const accessToken = getApp().findCustomerDemandAccess(demandId)?.accessToken;
    this.setData({demand:null,matches:[]});
    if (!demandId || (!accessToken && !getApp().isLoggedIn())) {
      this.setData({
        loading: false,
        error: '请先登录提交需求的客户账号'
      });
      return;
    }

    const app = getApp();
    this.setData({ loading: true, error: '' });
    Promise.all([
      app.fetchCustomerDemand(demandId, accessToken),
      app.fetchCustomerDemandMatches(demandId, accessToken),
      app.loadCatalog({force:true})
    ]).then(([demand, matches]) => {
      const formattedMatches = (matches || []).map((item) => Object.assign({}, item, {
        ayi: Object.assign({}, item.ayi, {
          portrait: app.globalData.ayis.find(a=>a.id===item.ayiId)?.portrait || '',
          avatarText: ((item.ayi && item.ayi.name) || '阿姨').slice(0, 1)
        })
      }));
      this.setData({
        demand: displayRecord(demand),
        matches: formattedMatches,
        noMatches: formattedMatches.length === 0,
        loading: false
      });
    }).catch(() => {
      this.setData({
        loading: false,
        error: '需求读取失败，请稍后再试'
      });
    });
  },

  goAyiDetail(event) {
    wx.navigateTo({
      url: `/pages/ayi-detail/ayi-detail?id=${event.currentTarget.dataset.id}`
    });
  },

  confirmMatch(event) {
    this.submitDecision(event.currentTarget.dataset.id, 'confirm', '确认选择这位阿姨？');
  },

  rejectMatch(event) {
    this.submitDecision(event.currentTarget.dataset.id, 'reject', '确认拒绝这位阿姨？');
  },

  submitDecision(matchId, decision, content) {
    if (this.deciding || this.data.loading) return;
    wx.showModal({
      title: '确认操作',
      content,
      success: (res) => {
        if (!res.confirm || this.deciding) return;
        this.deciding = true;
        wx.showLoading({ title: '提交中' });
        getApp().decideDemandMatch(matchId, this.data.demandId, decision)
          .then(() => {
            wx.hideLoading();
            wx.showToast({
              title: '已更新',
              icon: 'success'
            });
            this.loadDemand();
          })
          .catch((error) => {
            wx.hideLoading();
            wx.showToast({
              title: error && error.message ? error.message : '操作失败',
              icon: 'none'
            });
          }).finally(()=>{this.deciding=false;});
      }
    });
  },

  goBack() {
    wx.switchTab({
      url: '/pages/mine/mine'
    });
  }
});
