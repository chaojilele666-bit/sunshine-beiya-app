const preview = require('../../utils/team-preview');
function normalizeId(value) {
  return String(value || '');
}

Page({
  data: {
    storeId: '',
    store: null,
    featuredAyis: [],
    slide: 0,
    expanded:true,
    playing:true,
    notFound: false,
    loading: true,
    backendError: ''
  },

  onLoad(options) {
    this.jumpToTeam = options.section === 'team';
    this.setData({ storeId: normalizeId(options.id) });
  },

  onShow() {
    if (this.data.storeId) {
      this.loadStoreDetail();
    }
  },

  async loadStoreDetail() {
    const app = getApp();
    const id = this.data.storeId;
    const request = this.latest = {};
    this.setData({ loading: true });

    await app.loadBackendData({force:true});

    const reviewing = preview.active();
    const resolve = reviewing ? preview.photo : app.resolveImageForDisplay.bind(app);
    let storeList = app.globalData.backendStores || [];
    if (reviewing) {
      try { storeList = await preview.stores(); }
      catch {
        preview.clear();
        return this.setData({loading:false,notFound:true,store:null});
      }
    }
    const store = storeList.find(item => normalizeId(item.id) === id);
    const displayStore = store ? {...store} : null;
    if (store) {
      const load = src => resolve(src,{storeId:store.id});
      const photos = [store.image,...(store.gallery || [])].filter(Boolean);
      displayStore.gallery = (await Promise.all(photos.map(load))).filter(Boolean);
      displayStore.team = await Promise.all((store.team || []).slice()
        .sort((a,b) => Number(b.manager === true) - Number(a.manager === true))
        .map(async member => ({...member,photo:await load(member.photo)})));
    }
    const ayiSource = (app.globalData.ayis || []).filter(item =>
      normalizeId(item.storeId) === id && item.featured === true &&
      ['已认证','approved'].includes(item.status));
    if (request !== this.latest) return;
    if (reviewing!==preview.active()) return this.setData({loading:false,store:null,notFound:true});
    this.setData({
      preview:reviewing,
      slide: this.data.slide < (displayStore?.gallery.length || 0) ? this.data.slide : 0,
      store: displayStore,
      companyIntro:app.globalData.companyProfile?.introduction || '',
      featuredAyis: ayiSource,
      notFound: !displayStore,
      loading: false,
      backendError: app.globalData.backendError || ''
    }, () => {
      if (this.jumpToTeam && displayStore) {
        this.jumpToTeam = false;
        wx.pageScrollTo({selector:'#team',duration:240});
      }
    });
  },

  goBack() {
    wx.navigateBack({
      fail: () => {
        wx.switchTab({ url: '/pages/stores/stores' });
      }
    });
  },

  goAyiDetail(event) {
    const id = event.currentTarget.dataset.id;
    if (!id) return;
    wx.navigateTo({
      url: `/pages/ayi-detail/ayi-detail?id=${id}`
    });
  },

  bookAyi(event) {
    const id = event.currentTarget.dataset.id;
    if (id) wx.navigateTo({url:'/pages/booking/booking?id='+id});
  },

  toggleIntro() {
    this.setData({expanded:!this.data.expanded});
  },

  togglePlay() {
    this.setData({playing:!this.data.playing});
  },

  stepSlide(event) {
    const count = this.data.store?.gallery.length;
    if (count) this.setData({slide:(this.data.slide + count + Number(event.currentTarget.dataset.step)) % count});
  },

  changeSlide(event) {
    this.setData({slide:event.detail.current});
  },

  zoom(event) {
    const urls = this.data.store?.gallery;
    if (urls?.length) wx.previewImage({urls,current:urls[event.currentTarget.dataset.index]});
  },

  callStore: require('../../utils/store-contact'),

  copyStoreAddress() {
    const address = String(this.data.store?.address || '').trim();
    if (!address || address === '暂未填写') {
      wx.showToast({title:'门店地址待补充',icon:'none'});
      return;
    }
    wx.setClipboardData({
      data: address,
      fail: () => wx.showToast({title:'复制失败，请稍后重试',icon:'none'})
    });
  },

  navigateStore() {
    const store = this.data.store;
    if (!store) return;
    const latitude = Number(store.latitude);
    const longitude = Number(store.longitude);
    const fallback = reason => {
      const address = String(store.address || '').trim();
      const canCopy = !!address && address !== '暂未填写';
      wx.showModal({
        title: '门店导航',
        content: canCopy ? reason + '。可复制地址到高德、腾讯等地图搜索。\n' + address : reason + '，请咨询总部客服。',
        showCancel: canCopy,
        confirmText: canCopy ? '复制地址' : '知道了',
        success: res => {
          if (canCopy && res.confirm && this.data.store === store) this.copyStoreAddress();
        }
      });
    };
    if (!latitude || !longitude || Math.abs(latitude)>90 || Math.abs(longitude)>180) {
      fallback('门店定位待确认');
      return;
    }
    if (typeof wx.openLocation !== 'function') return fallback('微信地图不可用');
    const failed = err => {
      if (this.data.store === store && !/cancel/i.test(err?.errMsg || '')) fallback('微信地图打开失败');
    };
    try {
      wx.openLocation({
        latitude, longitude, scale: 18, name: store.name, address: store.address || '',
        fail: failed
      });
    } catch (err) {
      failed(err);
    }
  }
});
