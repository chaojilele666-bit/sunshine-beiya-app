const preview = require('../../utils/team-preview');
const DEFAULT_CITY = '北京';
const DEFAULT_ALL_DISTRICT = '全市区';
const DEFAULT_DISTRICTS = [DEFAULT_ALL_DISTRICT, '东城区', '朝阳区', '海淀区', '丰台区', '通州区', '西城区'];
const DEFAULT_FILTER_CONFIG = {
  visible: true,
  districts: DEFAULT_DISTRICTS,
  emptyText: '没有符合条件的门店，换个条件试试'
};
function parseConfig(value) {
  if (!value || typeof value !== 'string') return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (error) {
    return {};
  }
}

function visible(value) {
  return value !== false && value !== 'false' && value !== 0 && value !== '0';
}

function parseList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (!value || typeof value !== 'string') return [];
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

function uniqueList(list) {
  const seen = {};
  return list.filter((item) => {
    if (!item || seen[item]) return false;
    seen[item] = true;
    return true;
  });
}

function buildFilterConfig(module) {
  const config = module ? parseConfig(module.targetValue) : {};
  const configuredDistricts = parseList(config.districts || config.areas || (module && module.iconText));
  const districts = uniqueList([DEFAULT_ALL_DISTRICT].concat(configuredDistricts.length ? configuredDistricts : DEFAULT_DISTRICTS.slice(1)));
  return Object.assign({}, DEFAULT_FILTER_CONFIG, {
    visible: module ? visible(module.visible) : DEFAULT_FILTER_CONFIG.visible,
    districts,
    emptyText: config.emptyText || (module && module.description) || DEFAULT_FILTER_CONFIG.emptyText
  });
}

function sortStores(list) {
  return list
    .map((item, index) => ({ item, index }))
    .sort((a, b) => {
      const aHasSort = a.item.sort !== undefined && a.item.sort !== null && a.item.sort !== '';
      const bHasSort = b.item.sort !== undefined && b.item.sort !== null && b.item.sort !== '';
      if (aHasSort && bHasSort) return Number(a.item.sort || 0) - Number(b.item.sort || 0);
      if (aHasSort) return -1;
      if (bHasSort) return 1;
      return a.index - b.index;
    })
    .map((entry) => entry.item);
}

Page({
  data: {
    city: DEFAULT_CITY,
    query: '',

    storeFilterConfig: DEFAULT_FILTER_CONFIG,
    districtNames: DEFAULT_DISTRICTS,
    districts: [],
    activeDistrict: DEFAULT_ALL_DISTRICT,
    stores: [],
    visibleStores: [],
    emptyText: ''
  },

  onLoad() {
    this.setData({canPreview:preview.config().local});
    this.refreshDistricts();
  },

  toggleDistricts() {
    this.setData({menuOpen:!this.data.menuOpen});
  },

  togglePreview() {
    this.setData({menuOpen:false});
    if (this.data.preview) {
      preview.clear();
      return this.refreshStores();
    }
    wx.showModal({
      title:'总部预览', editable:true, placeholderText:'输入后台老师管理生成的预览码',
      success:async result=>{
        if (!result.confirm || !result.content) return;
        try {
          await preview.start(result.content);
          this.setData({preview:true,stores:[],visibleStores:[],emptyText:'正在加载总部预览…',
            query:'',activeDistrict:DEFAULT_ALL_DISTRICT});
          await this.refreshStores();
        } catch {
          wx.showToast({title:'请重新生成预览码',icon:'none'});
        }
      }
    });
  },

  onHide() {
    this.locationRequest = null;
    if (!this.returningFromPick) this.location = null;
  },

  refreshLocation() {
    if (!wx.getLocation) return;
    if (!this.locationAttempted || !wx.getSetting) return this.locate();
    const request = this.locationRequest = {};
    this.location = null;
    this.applyFilters();
    wx.getSetting({
      success: settings => {
        if (request === this.locationRequest && settings.authSetting?.['scope.userLocation']) this.locate();
      }
    });
  },

  async onShow() {
    const app = getApp();
    this.setData({loaded:false});
    const returningFromPick = this.returningFromPick;
    this.returningFromPick = false;
    if (!returningFromPick) this.refreshLocation();
    await app.loadBackendData({force:true});
    await this.refreshStores();
  },

  async refreshStores() {
    const app = getApp();
    const modules = app.globalData.serviceModules || [];
    const filterModule = modules.find((item) => item && item.moduleType === 'highlight'
      && item.targetType === 'stores_page_filter');
    const filterConfig = buildFilterConfig(filterModule);
    const request = this.latest = {};
    let nextStores = app.globalData.backendStores || [];
    if (preview.active()) {
      try { nextStores = await preview.stores(); }
      catch {
        if (request !== this.latest) return;
        preview.clear();
        return this.setData({error:true,loaded:true,stores:[],visibleStores:[],emptyText:'预览加载失败，请重新进入总部预览'});
      }
    }
    const reviewing = preview.active();
    const resolve = reviewing ? preview.photo : app.resolveImageForDisplay.bind(app);
    const visibleStoreSource = sortStores(nextStores.filter(store => store && store.visible !== false));
    filterConfig.districts = uniqueList([...filterConfig.districts,...visibleStoreSource.map(store=>store.district)]);
    const currentDistrict = filterConfig.districts.includes(this.data.activeDistrict)
      ? this.data.activeDistrict : DEFAULT_ALL_DISTRICT;
    const cards = visibleStoreSource.map(store=>{
      const team = (store.team || []).slice().sort((a,b)=>Number(!!b.manager)-Number(!!a.manager));
      return {...store,team,managerName:team.find(person=>person.manager)?.display || '',avatars:[],displayImage:''};
    });
    const render = stores=>this.setData({
      preview:reviewing, city:(app.globalData.companyProfile || {}).defaultCity || DEFAULT_CITY,
      storeFilterConfig:filterConfig,districtNames:filterConfig.districts,
      activeDistrict:currentDistrict,stores,loaded:true
    },()=>{this.refreshDistricts();this.applyFilters();});
    render(cards);
    const storesWithImages = await Promise.all(cards.map(async store => {
      const photo = async src => {
        if (!src) return '';
        try { return await resolve(src,{storeId:store.id}); } catch { return ''; }
      };
      const avatars = await Promise.all(store.team.slice(0,3).map(async person=>({
        id:person.id,src:await photo(person.photo)
      })));
      return {...store,avatars,displayImage:await photo(store.image)};
    }));
    if (request !== this.latest || reviewing!==preview.active()) return;
    this.setData({stores:storesWithImages},()=>this.applyFilters());
  },

  updateQuery(event) {
    this.setData({
      query: event.detail.value
    }, this.applyFilters);
  },

  chooseDistrict(event) {
    this.setData({
      menuOpen:false,
      activeDistrict: event.currentTarget.dataset.district
    }, () => {
      this.refreshDistricts();
      this.applyFilters();
    });
  },

  refreshDistricts() {
    const districts = this.data.districtNames.map((name) => ({
      name,
      activeClass: name === this.data.activeDistrict ? 'active' : ''
    }));
    this.setData({ districts });
  },

  locate() {
    this.locationAttempted = true;
    const request = this.locationRequest = {};
    if (this.data.menuOpen) this.setData({menuOpen:false});
    wx.getLocation({
      type:'gcj02',
      success: point => {
        if (request !== this.locationRequest) return;
        this.location = point;
        this.applyFilters();
      },
      fail: () => {
        if (request !== this.locationRequest) return;
        this.location = null;
        this.applyFilters();
        wx.showToast({title:'未获取位置，可按区域查找',icon:'none'});
      }
    });
  },

  chooseLocationFromMap() {
    if (typeof wx.chooseLocation !== 'function') {
      wx.showToast({title:'当前微信版本不支持选择位置',icon:'none'});
      return;
    }
    if (this.data.menuOpen) this.setData({menuOpen:false});
    const options = {
      success: point => {
        const latitude = Number(point && point.latitude);
        const longitude = Number(point && point.longitude);
        if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
            Math.abs(latitude) > 90 || Math.abs(longitude) > 180 || (latitude === 0 && longitude === 0)) {
          wx.showToast({title:'未选择有效位置',icon:'none'});
          return;
        }
        this.locationRequest = null;
        this.location = {latitude,longitude};
        this.manualLocation = {
          name: String(point.name || '').trim(),
          address: String(point.address || '').trim()
        };
        this.applyFilters();
        wx.showToast({title:'已按所选位置排序',icon:'none'});
      },
      fail: error => {
        this.returningFromPick = false;
        if (/cancel/i.test((error && error.errMsg) || '')) return;
        wx.showToast({title:'选择位置失败，可按区域筛选或复制门店地址',icon:'none'});
      }
    };
    if (this.location) {
      options.latitude = this.location.latitude;
      options.longitude = this.location.longitude;
    }
    this.returningFromPick = true;
    try {
      wx.chooseLocation(options);
    } catch (error) {
      this.returningFromPick = false;
      wx.showToast({title:'选择位置失败，可按区域筛选或复制门店地址',icon:'none'});
    }
  },

  distance(store) {
    const lat = Number(store.latitude);
    const lng = Number(store.longitude);
    if (!this.location || !lat || !lng || Math.abs(lat)>90 || Math.abs(lng)>180) return null;
    const rad = Math.PI/180;
    const a = Math.sin((lat-this.location.latitude)*rad/2)**2 +
      Math.cos(lat*rad)*Math.cos(this.location.latitude*rad)*Math.sin((lng-this.location.longitude)*rad/2)**2;
    return 12742*Math.asin(Math.sqrt(Math.min(1,a)));
  },

  applyFilters() {
    const keyword = this.data.query.trim();
    const district = this.data.activeDistrict;
    const stores = this.data.stores.filter(store =>
      district === DEFAULT_ALL_DISTRICT || store.district === district
    ).map(store=>{
      const distance = this.distance(store);
      return {...store,distance,distanceText:distance===null?'':distance.toFixed(1)+' km'};
    }).sort((a,b)=>(a.distance ?? Infinity)-(b.distance ?? Infinity));
    const list = stores.filter(store => [store.name,store.address,store.area,store.district,...(store.tags || []),
      ...(store.team || []).map(person => [person.display,person.area,person.skills,person.position].join(' '))
    ].join(' ').includes(keyword));
    this.setData({
      error:!this.data.preview && !!getApp().globalData.backendError,
      visibleStores: this.data.storeFilterConfig.visible === false ? [] : list,
      emptyText: (!this.data.preview && getApp().globalData.backendError) || (this.data.storeFilterConfig.visible === false
        ? this.data.storeFilterConfig.emptyText
        : (list.length ? '' : this.data.storeFilterConfig.emptyText))
    });
  },

  showStore(event) {
    const {id,team} = event.currentTarget.dataset;
    if (id) wx.navigateTo({url:'/pages/store-detail/store-detail?id='+id+(team?'&section=team':'')});
  }
});
