const { formatTime } = require('../../utils/time');

const CATEGORY_OPTIONS = [
  { key: '', label: '全部' },
  { key: 'unread', label: '未读' },
  { key: 'demand', label: '客户需求' },
  { key: 'interview', label: '面试' },
  { key: 'application', label: '接单申请' },
  { key: 'review', label: '资料审核' }
];

const ALLOWED_PAGES = [
  '/pages/demand-detail/demand-detail',
  '/pages/my-applications/my-applications',
  '/pages/service/service',
  '/pages/ayi-profile/ayi-profile',
  '/pages/ayi-certs/ayi-certs',
  '/pages/mine/mine',
  '/pages/messages/messages'
];

function typeLabel(type) {
  const value = String(type || '');
  if (/interview|appointment/.test(value)) return '面试';
  if (value.indexOf('application') >= 0) return '接单申请';
  if (value.indexOf('review') >= 0) return '资料审核';
  if (value.indexOf('demand') >= 0) return '客户需求';
  return '业务提醒';
}

Page({
  data: {
    categories: CATEGORY_OPTIONS,
    activeCategory: '',
    messages: [],
    total: 0,
    loading: false,
    empty: true,
    needLogin: false,
    loadError: ''
  },

  onHide() {
    this.sequence++;
    this.action = null;
  },

  onShow() {
    this.action = null;
    this.setData({marking:false,loadingMore:false});
    const app = getApp();
    this.sequence = (this.sequence || 0) + 1;
    if (!app.isLoggedIn()) {
      this.setData({
        needLogin: true,
        loading: false,
        empty: true,
        messages: [],
        total: 0
      });
      app.updateUnreadBadge(0);
      return;
    }
    this.setData({ needLogin: false, messages:[], total:0 });
    this.loadMessages();
  },

  loadMore() {
    if (!this.data.loading && !this.data.loadingMore && this.data.messages.length < this.data.total) {
      return this.loadMessages(this.page + 1);
    }
  },

  loadMessages(page = 1) {
    const app = getApp();
    const sequence = ++this.sequence;
    const token = app.globalData?.authToken;
    const active = this.data.activeCategory;
    const filters = { page, pageSize: 30 };
    if (active === 'unread') {
      filters.unread = 'true';
    } else if (active) {
      filters.messageType = active;
    }
    this.setData({ loading: page===1, loadingMore:page>1, loadError: '' });
    return app.fetchNotifications(filters)
      .then((result) => {
        if (this.sequence !== sequence || token !== app.globalData?.authToken) return;
        this.page = page;
        const batch = (result.items || []).map((item) => Object.assign({}, item, {
          typeLabel: typeLabel(item.messageType),
          timeText: formatTime(item.createdAt || item.scheduledAt)
        }));
        const messages = page===1 ? batch : this.data.messages.concat(batch.filter(item =>
          !this.data.messages.some(previous=>previous.id===item.id)));
        this.setData({
          loadingMore:false,
          messages,
          total: Number(result.total || messages.length),
          empty: messages.length === 0,
          loading: false,
          loadError: ''
        });
        if (page===1) app.fetchUnreadCount();
      })
      .catch(() => {
        if (this.sequence !== sequence || token !== app.globalData?.authToken) return;
        if (page>1) {
          this.setData({loadingMore:false});
          return wx.showToast({title:'未能加载更多，请重试',icon:'none'});
        }
        this.setData({
          messages: [],
          total: 0,
          empty: false,
          loading: false,
          loadError: '服务暂时不可用，请稍后重试'
        });
        wx.showToast({ title: '消息加载失败，请稍后重试', icon: 'none' });
      });
  },

  switchCategory(event) {
    if (this.data.loading && this.data.activeCategory === (event.currentTarget.dataset.key || '')) return;
    this.setData({ activeCategory: event.currentTarget.dataset.key || '' });
    this.loadMessages();
  },

  markAllRead() {
    return this.readMessages();
  },

  openMessage(event) {
    const id = event.currentTarget.dataset.id;
    const message = this.data.messages.find(item => String(item.id) === String(id));
    if (message) return this.readMessages(message);
  },

  async readMessages(message) {
    if (this.action || this.data.loading) return;
    const app = getApp();
    const token = app.globalData?.authToken;
    const action = this.action = {};
    const current = () => this.action === action && token === app.globalData?.authToken;
    if (!message) this.setData({marking:true});
    try {
      if (message) await app.markNotificationRead(message.id);
      else await app.markAllNotificationsRead();
      if (!current()) return;
      if (!message) wx.showToast({title:'已全部标记为已读',icon:'none'});
      if (message && ALLOWED_PAGES.includes(message.pagePath) && message.pagePath !== '/pages/messages/messages') {
        app.fetchUnreadCount();
        this.navigateMessage(message);
      } else await this.loadMessages();
    } catch {
      if (current()) wx.showToast({title:'消息状态更新失败，请重试',icon:'none'});
    } finally {
      if (this.action === action) {
        this.action = null;
        if (!message) this.setData({marking:false});
      }
    }
  },

  navigateMessage(message) {
    const path = ALLOWED_PAGES.includes(message.pagePath) ? message.pagePath : '/pages/messages/messages';
    if (path === '/pages/messages/messages') return;
    const params = message.pageParams || {};
    const query = Object.keys(params)
      .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
      .join('&');
    const url = `${path}${query ? `?${query}` : ''}`;
    if (['/pages/service/service', '/pages/mine/mine'].includes(path)) {
      wx.switchTab({ url: path });
      return;
    }
    wx.navigateTo({
      url,
      fail: () => {
        wx.showToast({ title: '暂时无法打开相关记录', icon: 'none' });
      }
    });
  },

  goLogin() {
    getApp().redirectToLogin('/pages/messages/messages');
  },

  goHome() {
    wx.switchTab({ url: '/pages/home/home' });
  }
});
