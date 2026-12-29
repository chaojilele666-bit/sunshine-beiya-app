const { getNetworkConfig, imageUrl } = require('./config/network');
const network = getNetworkConfig(wx);
const resolvePublicImage = (value) => imageUrl(value, network);
const BACKEND_BASE_URL = network.origin;
const scope = `${network.version}:${network.origin}:`;
const CUSTOMER_DEMAND_ACCESS_KEY = scope + 'customerDemandAccessList:';
const MINIPROGRAM_AUTH_TOKEN_KEY = scope + 'miniprogramAuthToken';
const MINIPROGRAM_AUTH_USER_KEY = scope + 'miniprogramAuthUser';
const MINIPROGRAM_GUEST_KEY = scope + 'miniprogramGuestMode';
const LOGIN_REDIRECT_KEY = scope + 'miniprogramLoginRedirect';
const ROLE_KEY = scope + 'role';
const imageDisplayCache = {};
const imageRequests = new Map();
const DEFAULT_COMPANY_PROFILE = {
  companyName: '',
  shortName: '',
  companyLogo: '',
  defaultCity: '',
  introduction: '',
  customerServicePhone: '',
  address: '',
  businessHours: ''
};

function hashString(value) {
  let hash = 0;
  const text = String(value || '');
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash << 5) - hash) + text.charCodeAt(index);
    hash |= 0;
  }
  return Math.abs(hash).toString(16);
}

function imageExtensionFromUrl(url) {
  const cleanUrl = String(url || '').split('?')[0].split('#')[0].toLowerCase();
  const match = cleanUrl.match(/\.([a-z0-9]+)$/);
  if (!match) return 'png';
  if (['jpg', 'jpeg', 'png'].includes(match[1])) return match[1];
  return 'png';
}

function imageSourceType(url) {
  const value = String(url || '');
  if (!value) return 'empty';
  if (network.local && (value.startsWith(`${network.origin}/uploads/`) ||
      value.startsWith(`${network.origin}/api/registration-photo/`))) return 'http-local';
  if (value.indexOf('https://') === 0) return 'https';
  if (value.indexOf('wxfile://') === 0 || value.indexOf('file://') === 0 || value.indexOf('http://tmp/') === 0 || value.charAt(0) === '/') return 'local-file';
  return 'other';
}

function imageInfo(src) {
  const value = String(src || '');
  return {
    imageType: value.startsWith('data:image/') ? 'data-url' : (value ? 'url' : 'empty'),
    imageLength: value.length
  };
}

function normalizeDemandStatus(status) {
  const map = {
    顾问待联系: '待处理',
    待跟进: '待处理',
    待匹配: '匹配中',
    已推荐: '匹配中',
    已面试: '已匹配',
    已成交: '已匹配',
    已取消: '已关闭'
  };
  return map[status] || status || '待处理';
}

// Local V12 returns full business rows. Only pass public card fields to pages.
function localCatalog(data) {
  const ayis = data.ayis.map((item) => {
    const card = { name: item.name ? String(item.name).slice(0, 1) + '阿姨' : '家政员' };
    for (const key of ['id', 'age', 'hometown', 'serviceType', 'experience', 'liveType', 'salary',
      'availableTime', 'skills', 'storeId', 'featured', 'featuredTitle', 'status', 'intro',
      'serviceStatus', 'recommendable','portraitPath','workHistory','skillStatus','reviews','regions','startDate']) card[key] = item[key];
    return card;
  });
  const demands = data.demands.map(({ id, serviceType, city, startTime, budget, status }) =>
    ({ id, serviceType, city, startTime, budget, status }));
  return { ayis, demands, source: data.source, stores: data.stores, serviceModules: data.serviceModules,
    banners: data.banners, companyProfile: data.companyProfile };
}

function normalizeAyi(item, index) {
  const serviceType = item.serviceType || item.role || '家政';
  const surname = (item.name || '阿姨').slice(0, 1);
  const colors = ['#d9f1e9', '#f8e7d6', '#e7edff', '#e8f0f3', '#e9f5df', '#ffe7ef'];
  const salary = String(item.salary || '').trim() || '面议';
  const hometown = String(item.hometown || '').trim();
  const experienceText = item.experience != null && item.experience !== '' ? item.experience + ' 年经验' : '';
  const ageText = item.age ? item.age + ' 岁' : '';
  const regions = Array.isArray(item.regions) ? item.regions : [];
  const time = String(item.availableTime || '').trim();
  const today = new Date(Date.now()+8*3600000).toISOString().slice(0,10);
  const schedule = item.recommendable===false ? '暂不可约' : item.startDate>=today ? item.startDate+' 可上户' :
    (time && !/^\d+$/.test(time) ? time : '档期待确认');
  return Object.assign({}, item, {
    id: item.id,
    hometown, ageText, experienceText,
    summary:[ageText,experienceText,hometown].filter(Boolean).join(' · '),
    salaryText:/^\d/.test(salary) ? '¥'+salary : salary,
    role: serviceType,
    serviceType,
    avatarText: surname,
    portrait: /^\/api\/ayi-photo\/[1-9]\d*\/[a-f0-9]{32}$/.test(item.portraitPath) ? network.origin+item.portraitPath : '',
    regions,
    reviews: Array.isArray(item.reviews) ? item.reviews : [],
    avatarColor: item.avatarColor || colors[index % colors.length],
    salary,
    rating: item.rating || '',
    orders: item.orders || 0,
    skills: Array.isArray(item.skills) ? item.skills.filter(s=>s && !/^\d+$/.test(String(s).trim())) : [],
    badges: item.badges || (['已认证', 'approved'].includes(item.status) ? ['资料已审核'] : []),
    schedule,
    liveType: item.liveType || '待确认',
    area: regions.join('、') || item.area || '待确认',
    available: schedule,
    comment: item.comment || '',
    intro: item.intro && !/^\s*\d+\s*$/.test(item.intro) ? item.intro : '',
    detail: Array.isArray(item.detail) ? item.detail : []
  });
}

function normalizeDemand(item) {
  return Object.assign({}, item, {
    id: item.id,
    name: item.customerName || item.name || '客户',
    serviceType: item.serviceType || '家政',
    city: item.city || '北京',
    address: item.address || item.area || '',
    startTime: item.startTime || '待确认',
    budget: item.budget || '面议',
    familyInfo: item.familyInfo || item.note || '',
    status: normalizeDemandStatus(item.status),
    createdAt: item.createdAt || item.source || '后台数据'
  });
}

function normalizeStore(item, index) {
  const colors = ['#d9f1e9', '#f8e7d6', '#e7edff', '#e9f5df', '#e8f0f3'];
  return Object.assign({}, item, {
    id: item.id,
    color: item.color || colors[index % colors.length],
    tags: Array.isArray(item.tags) ? item.tags : [],
    canStay: Boolean(item.canStay),
    imageLoadFailed: false
  }, imageInfo(item.image));
}

function logStoreSource(source, stores) {
  console.info(`[stores] source=${source}`);
  console.info(`[stores] count=${stores.length}`);
  stores.forEach((store) => {
    console.info(`[stores] storeId=${store.id} imageType=${store.imageType} imageLength=${store.imageLength}`);
  });
}

function resolveImageForDisplay(value, options) {
  const imageUrl = resolvePublicImage(value);
  const storeId = options && options.storeId ? options.storeId : '-';
  const sourceType = imageSourceType(imageUrl);
  const urlLength = String(imageUrl || '').length;

  if (!imageUrl) return Promise.resolve('');
  if (sourceType === 'https' || sourceType === 'local-file') return Promise.resolve(imageUrl);
  if (sourceType !== 'http-local') return Promise.resolve(imageUrl);
  if (imageDisplayCache[imageUrl]) return Promise.resolve(imageDisplayCache[imageUrl]);
  if (imageRequests.has(imageUrl)) return imageRequests.get(imageUrl);

  const request = new Promise((resolve) => {
    wx.request({
      url: imageUrl,
      method: 'GET',
      timeout: 12000,
      responseType: 'arraybuffer',
      success: (res) => {
        const type = res.header?.['Content-Type'] || res.header?.['content-type'] || '';
        if (res.statusCode < 200 || res.statusCode >= 300 || !res.data?.byteLength ||
            (type && !type.startsWith('image/'))) {
          console.warn(`[store-image] storeId=${storeId} source=${sourceType} urlLength=${urlLength} status=request-failed statusCode=${res.statusCode}`);
          resolve('');
          return;
        }

        const extension = type.startsWith('image/jpeg') ? 'jpg' : imageExtensionFromUrl(imageUrl);
        const filePath = `${wx.env.USER_DATA_PATH}/store-image-${hashString(imageUrl)}.${extension}`;
        wx.getFileSystemManager().writeFile({
          filePath,
          data: res.data,
          success: () => {
            imageDisplayCache[imageUrl] = filePath;
            console.info(`[store-image] storeId=${storeId} source=${sourceType} urlLength=${urlLength} status=resolved written=true`);
            resolve(filePath);
          },
          fail: (error) => {
            console.warn(`[store-image] storeId=${storeId} source=${sourceType} urlLength=${urlLength} status=write-failed error=${error && error.errMsg ? error.errMsg : 'unknown'}`);
            resolve('');
          }
        });
      },
      fail: (error) => {
        console.warn(`[store-image] storeId=${storeId} source=${sourceType} urlLength=${urlLength} status=request-failed error=${error && error.errMsg ? error.errMsg : 'unknown'}`);
        resolve('');
      }
    });
  }).finally(() => imageRequests.delete(imageUrl));
  imageRequests.set(imageUrl, request);
  return request;
}

function normalizeServiceModules(modules) {
  if (!modules || !modules.length) {
    return [];
  }
  return modules.map((item) => ({
    id: item.id,
    title: item.title || item.label || '',
    description: item.summary || item.description || item.value || '',
    label: item.title,
    value: item.summary,
    image: item.image,
    moduleType: item.moduleType || item.module_type || 'highlight',
    iconText: item.iconText || item.icon_text || (item.title || '').slice(0, 1),
    iconImage: item.iconImage || item.icon_image || '',
    theme: item.theme || 'green',
    targetType: item.targetType || item.target_type || '无跳转',
    targetValue: item.targetValue || item.target_value || '',
    sort: Number(item.sort || 0),
    visible: item.visible !== false
  }));
}

function normalizeCompanyProfile(profile) {
  const source = profile || {};
  return {
    companyName: source.companyName || source.company_name || '',
    shortName: source.shortName || source.short_name || '',
    companyLogo: source.companyLogo || source.company_logo || '',
    defaultCity: source.defaultCity || source.default_city || '',
    introduction: source.introduction || '',
    customerServicePhone: source.customerServicePhone || source.customer_service_phone || '',
    address: source.address || '',
    businessHours: source.businessHours || source.business_hours || ''
  };
}

App({
  globalData: {
    city: '北京',
    backendBaseUrl: BACKEND_BASE_URL,
    backendReady: false,
    backendError: '',
    role: '',
    ayis: [],
    backendAyis: [],
    backendDemands: [],
    backendStores: [],
    backendSource: '',
    serviceModules: [],
    banners: [],
    companyProfile: Object.assign({}, DEFAULT_COMPANY_PROFILE),
    isLoggedIn: false,
    isGuest: false,
    accessToken: '',
    currentUser: null,
    currentIdentity: '',
    authToken: '',
    authUser: null,
    appointments: [],
    demands: [],
    applications: [],
    ayiProfile: null,
    certUploadEnabled: false,
    accountError: '',
    pendingServiceType: ''
  },

  onLaunch() {
    this.globalData.role = wx.getStorageSync(ROLE_KEY) || '';
    this.globalData.authToken = wx.getStorageSync(MINIPROGRAM_AUTH_TOKEN_KEY) || '';
    this.globalData.accessToken = this.globalData.authToken;
    this.globalData.authUser = wx.getStorageSync(MINIPROGRAM_AUTH_USER_KEY) || null;
    this.globalData.currentUser = this.globalData.authUser;
    this.globalData.currentIdentity = this.globalData.role || '';
    this.globalData.isLoggedIn = Boolean(this.globalData.authToken);
    this.globalData.isGuest = !this.globalData.isLoggedIn && wx.getStorageSync(MINIPROGRAM_GUEST_KEY) === '1';
    this.loadBackendData();
  },

  normalizeErrorMessage(error, fallback) {
    const raw = error && error.message ? String(error.message) : '';
    if (!raw) return fallback || '操作失败，请稍后重试';
    if (raw.indexOf('Unknown auth endpoint') >= 0) return '登录服务暂时不可用，请稍后重试';
    if (raw.indexOf('小程序登录尚未完成配置') >= 0 || raw.indexOf('WECHAT_NOT_CONFIGURED') >= 0) return '微信登录尚未完成配置，请暂时使用游客模式';
    if (raw.indexOf('手机号授权失败') >= 0 || raw.indexOf('WECHAT_PHONE') >= 0) return '手机号授权失败';
    if (raw.indexOf('ECONNREFUSED') >= 0 || raw.indexOf('request:fail') >= 0 || raw.indexOf('Network') >= 0) return '网络异常，请检查网络后重试';
    if (/^\d{3}$/.test(raw) || raw.indexOf('404') >= 0 || raw.indexOf('{') === 0) return fallback || '登录服务暂时不可用，请稍后重试';
    return raw;
  },

  requestBackend(path, method, data, headers) {
    const isPublic = path.split('?')[0] === 'miniprogram' || path.startsWith('auth/wechat-');
    const token = isPublic ? '' : this.globalData.authToken;
    return new Promise((resolve, reject) => {
      wx.request({
        url: `${BACKEND_BASE_URL}/api/${path}`,
        timeout: 15000,
        method: method || 'GET',
        data: data || {},
        header: Object.assign({
          'content-type': 'application/json'
        }, token ? {
          Authorization: `Bearer ${token}`
        } : {}, headers || {}),
        success: (res) => {
          if (!isPublic && token !== this.globalData.authToken) {
            reject(new Error('账号状态已变化，请重新操作'));
            return;
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            if (!res.data || typeof res.data !== 'object' || res.data.ok === false) {
              reject(new Error('服务返回异常，请稍后重试'));
              return;
            }
            resolve(res.data);
            return;
          }
          if (!isPublic && res.statusCode === 401 && token) {
            const targetUrl = this.getCurrentPageUrl();
            this.clearAuth();
            wx.showToast({ title: '登录已过期，请重新登录', icon: 'none' });
            this.redirectToLogin(targetUrl);
            reject(new Error('登录已过期，请重新登录'));
            return;
          }
          if (path === 'auth/wechat-login' || path === 'auth/wechat-phone-login') {
            const reasons = {
              WECHAT_NOT_CONFIGURED: '微信登录尚未完成配置，请暂时使用游客模式',
              WECHAT_CODE_FAILED: '微信登录凭证验证失败，请重新登录',
              WECHAT_ACCESS_TOKEN_FAILED: '手机号服务暂不可用，请使用微信一键登录',
              WECHAT_TIMEOUT: '微信服务响应超时，请稍后重试',
              WECHAT_SCHEMA_OUTDATED: '登录服务需要更新，请联系管理员'
            };
            const code = res.data && res.data.code;
            if (Object.prototype.hasOwnProperty.call(reasons, code)) {
              reject(new Error(reasons[code]));
              return;
            }
          }
          const message = res.data && (res.data.error || res.data.message)
            ? (res.data.error || res.data.message)
            : `后台接口异常 ${res.statusCode}`;
          reject(new Error(this.normalizeErrorMessage(new Error(message), '登录服务暂时不可用，请稍后重试')));
        },
        fail: (error) => reject(new Error(this.normalizeErrorMessage(error, '网络异常，请检查网络后重试')))
      });
    });
  },

  saveAuth(result, selectedRole) {
    const token = result && result.token ? result.token : '';
    const user = result && result.user ? result.user : null;
    if (!token || !user || !user.id || !['customer', 'ayi'].includes(user.role)) {
      throw new Error('登录信息不完整，请重试');
    }
    if (selectedRole !== this.globalData.role || (selectedRole && selectedRole !== user.role)) {
      // Discard only the newly issued session, never switch the active account implicitly.
      wx.request({
        url: BACKEND_BASE_URL + '/api/auth/logout',
        method: 'POST',
        header: { Authorization: 'Bearer ' + token },
        timeout: 5000,
        fail: () => {}
      });
      if (selectedRole !== this.globalData.role) throw new Error('身份已切换，请重新登录');
      const bound = user.role === 'customer' ? '客户' : '阿姨';
      const wanted = selectedRole === 'ayi' ? '阿姨' : '客户';
      throw new Error('此账号已绑定' + bound + '身份。请返回切换到' + bound + '，或使用其他微信账号登录' + wanted + '端。');
    }
    this.resetPrivateData();
    this.globalData.authToken = token;
    this.globalData.accessToken = token;
    this.globalData.authUser = user;
    this.globalData.currentUser = user;
    this.globalData.isLoggedIn = Boolean(token);
    this.globalData.isGuest = false;
    if (token) {
      wx.setStorageSync(MINIPROGRAM_AUTH_TOKEN_KEY, token);
    }
    wx.removeStorageSync(MINIPROGRAM_GUEST_KEY);
    if (user) {
      wx.setStorageSync(MINIPROGRAM_AUTH_USER_KEY, user);
      if (user.role === 'customer' || user.role === 'ayi') {
        this.setRole(user.role);
      }
    }
  },

  resetPrivateData() {
    this.privateRequest = null;
    this.unreadRequest = null;
    Object.assign(this.globalData, {
      appointments: [], demands: [], applications: [], ayiProfile: null, certUploadEnabled: false, accountError: ''
    });
    this.updateUnreadBadge(0);
  },

  logout() {
    // requestBackend captures the outgoing token synchronously. Clear private data
    // now, so a slow logout cannot clear a different user's newly issued session.
    const request = this.isLoggedIn() ? this.requestBackend('auth/logout', 'POST') : Promise.resolve();
    this.clearAuth();
    return request.catch(() => {});
  },

  clearAuth() {
    this.resetPrivateData();
    if (this.globalData.authUser) {
      wx.removeStorageSync(CUSTOMER_DEMAND_ACCESS_KEY + this.globalData.authUser.id);
    }
    this.globalData.authToken = '';
    this.globalData.accessToken = '';
    this.globalData.authUser = null;
    this.globalData.currentUser = null;
    this.globalData.isLoggedIn = false;
    wx.removeStorageSync(LOGIN_REDIRECT_KEY);
    wx.removeStorageSync(MINIPROGRAM_AUTH_TOKEN_KEY);
    wx.removeStorageSync(MINIPROGRAM_AUTH_USER_KEY);
  },

  enterGuestMode() {
    this.clearAuth();
    this.globalData.isGuest = true;
    wx.setStorageSync(MINIPROGRAM_GUEST_KEY, '1');
  },

  isLoggedIn() {
    return Boolean(this.globalData.authToken);
  },

  getCurrentPageUrl() {
    const pages = getCurrentPages ? getCurrentPages() : [];
    const page = pages[pages.length - 1];
    if (!page || !page.route) return '/pages/home/home';
    const options = page.options || {};
    const query = Object.keys(options)
      .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(options[key])}`)
      .join('&');
    return `/${page.route}${query ? `?${query}` : ''}`;
  },

  redirectToLogin(targetUrl) {
    const url = targetUrl || this.getCurrentPageUrl();
    wx.setStorageSync(LOGIN_REDIRECT_KEY, url);
    wx.navigateTo({
      url: `/pages/login/login?redirect=${encodeURIComponent(url)}`
    });
  },

  resumeAfterLogin(fallbackUrl) {
    const target = wx.getStorageSync(LOGIN_REDIRECT_KEY) || fallbackUrl || '/pages/home/home';
    wx.removeStorageSync(LOGIN_REDIRECT_KEY);
    const path = target.split('?')[0];
    if (['/pages/home/home', '/pages/service/service', '/pages/stores/stores', '/pages/mine/mine'].includes(path)) {
      // 登录后从非 tab 的登录页回到目标 tab；开发工具/部分基础库会保留登录页。
      // reLaunch 可可靠清掉登录页栈，失败时再回退到原来的 switchTab。
      wx.reLaunch({ url: path, fail: () => wx.switchTab({ url: path }) });
      return;
    }
    const stack = getCurrentPages();
    const previous = stack[stack.length - 2];
    if (previous && '/' + previous.route === path) {
      wx.navigateBack({ delta: 1 });
      return;
    }
    wx.redirectTo({
      url: target,
      fail: () => wx.switchTab({ url: '/pages/home/home' })
    });
  },

  requireLogin(options) {
    if (this.isLoggedIn()) return Promise.resolve(true);
    const targetUrl = options && options.redirectUrl ? options.redirectUrl : this.getCurrentPageUrl();
    return new Promise((resolve, reject) => {
      wx.showModal({
        title: '此功能需要登录',
        content: '登录后可以继续当前操作。',
        confirmText: '去登录',
        cancelText: '暂不登录',
        success: (res) => {
          if (res.confirm) {
            this.redirectToLogin(targetUrl);
          }
          const error = new Error('LOGIN_REQUIRED');
          error.code = 'LOGIN_REQUIRED';
          reject(error);
        },
        fail: () => {
          const error = new Error('LOGIN_REQUIRED');
          error.code = 'LOGIN_REQUIRED';
          reject(error);
        }
      });
    });
  },

  ensureWechatLogin() {
    return new Promise((resolve, reject) => {
      wx.login({
        success: (res) => {
          if (res.code) {
            resolve(res.code);
            return;
          }
          reject(new Error('微信登录失败，请稍后重试'));
        },
        fail: () => reject(new Error('未能获取微信登录凭证，请检查微信网络后重试'))
      });
    });
  },

  loginWithWechat() {
    const selectedRole = this.globalData.role;
    return this.ensureWechatLogin()
      .then((code) => this.requestBackend('auth/wechat-login', 'POST', {
        code,
        role: selectedRole || 'customer',
        source: 'miniprogram'
      }))
      .then((result) => {
        this.saveAuth(result, selectedRole);
        return result;
      })
      .catch((error) => {
        throw new Error(this.normalizeErrorMessage(error, '微信登录失败，请稍后重试'));
      });
  },

  loginWithWechatPhone(phoneCode) {
    if (!phoneCode) {
      return Promise.reject(new Error('您已取消手机号授权'));
    }
    const selectedRole = this.globalData.role;
    return this.ensureWechatLogin()
      .then((loginCode) => this.requestBackend('auth/wechat-phone-login', 'POST', {
        loginCode,
        phoneCode,
        role: selectedRole || 'customer',
        source: 'miniprogram'
      }))
      .then((result) => {
        this.saveAuth(result, selectedRole);
        return result;
      })
      .catch((error) => {
        const message = this.normalizeErrorMessage(error, '手机号授权失败');
        if (message.indexOf('微信登录尚未完成配置') >= 0) {
          throw new Error('手机号登录尚未完成配置，请暂时使用游客模式');
        }
        throw new Error(message);
      });
  },

  fetchNotifications(options) {
    if (!this.globalData.authToken || this.globalData.isGuest) {
      return Promise.resolve({ items: [], total: 0 });
    }
    const query = [];
    const filters = options || {};
    Object.keys(filters).forEach((key) => {
      if (filters[key] !== undefined && filters[key] !== '') {
        query.push(`${encodeURIComponent(key)}=${encodeURIComponent(filters[key])}`);
      }
    });
    return this.requestBackend(`notifications${query.length ? `?${query.join('&')}` : ''}`);
  },

  fetchUnreadCount() {
    if (!this.globalData.authToken || this.globalData.isGuest) {
      this.updateUnreadBadge(0);
      return Promise.resolve(0);
    }
    if (this.unreadRequest) return this.unreadRequest;
    const request = this.requestBackend('notifications/unread-count')
      .then((data) => {
        if (request !== this.unreadRequest) return 0;
        const count = Number(data.count || 0);
        this.updateUnreadBadge(count);
        return count;
      })
      .catch(() => {
        if (request === this.unreadRequest) this.updateUnreadBadge(0);
        return 0;
      }).finally(() => {
        if (request === this.unreadRequest) this.unreadRequest = null;
      });
    this.unreadRequest = request;
    return request;
  },

  updateUnreadBadge(count) {
    const number = Number(count || 0);
    if (number > 0) {
      wx.setTabBarBadge({
        index: 3,
        text: number > 99 ? '99+' : String(number)
      });
      return;
    }
    wx.removeTabBarBadge({ index: 3 });
  },

  markNotificationRead(id) {
    return this.requestBackend(`notifications/${id}/read`, 'PUT')
      .then((result) => {
        this.unreadRequest = null;
        return result;
      });
  },

  markAllNotificationsRead() {
    return this.requestBackend('notifications/read-all', 'PUT')
      .then((result) => {
        this.unreadRequest = null;
        return result;
      });
  },

  requestNotificationSubscriptions(types) {
    if (!wx.requestSubscribeMessage) return Promise.resolve({});
    return this.requestBackend('notifications/subscription-config')
      .then((data) => {
        const wanted = Array.isArray(types) ? types : [];
        const tmplIds = (data.templates || [])
          .filter((item) => !wanted.length || wanted.includes(item.type))
          .map((item) => item.templateId)
          .filter(Boolean);
        if (!tmplIds.length) return {};
        return new Promise((resolve) => {
          wx.requestSubscribeMessage({
            tmplIds,
            success: resolve,
            fail: () => resolve({})
          });
        });
      })
      .catch(() => ({}));
  },

  getStoredCustomerDemandAccessList() {
    const user = this.globalData.authUser;
    if (!user || user.role !== 'customer') return [];
    const list = wx.getStorageSync(CUSTOMER_DEMAND_ACCESS_KEY + user.id);
    return Array.isArray(list) ? list.filter((item) => item && item.demandId && item.accessToken) : [];
  },

  saveCustomerDemandAccess(demandId, accessToken) {
    if (!demandId || !accessToken || !this.globalData.authUser) return;
    const list = this.getStoredCustomerDemandAccessList();
    const next = [
      { demandId, accessToken, savedAt: new Date().toISOString() },
      ...list.filter((item) => String(item.demandId) !== String(demandId))
    ];
    try {
      wx.setStorageSync(CUSTOMER_DEMAND_ACCESS_KEY + this.globalData.authUser.id, next.slice(0, 50));
    } catch (error) {
      // Account-owned demands can still be retrieved from the server.
    }
  },

  findCustomerDemandAccess(demandId) {
    return this.getStoredCustomerDemandAccessList().find((item) => String(item.demandId) === String(demandId));
  },

  fetchCustomerDemand(demandId, accessToken) {
    const token = accessToken || (this.findCustomerDemandAccess(demandId) || {}).accessToken;
    if (!token && !this.isLoggedIn()) return this.requireLogin();
    return this.requestBackend(`miniprogram/demands/${demandId}`, 'GET', {}, token ? { 'X-Demand-Access-Token': token } : {})
      .then((data) => normalizeDemand(data.demand));
  },

  fetchCustomerDemandMatches(demandId, accessToken) {
    const token = accessToken || (this.findCustomerDemandAccess(demandId) || {}).accessToken;
    if (!token && !this.isLoggedIn()) return this.requireLogin();
    return this.requestBackend(`miniprogram/demands/${demandId}/matches`, 'GET', {}, token ? { 'X-Demand-Access-Token': token } : {})
      .then((data) => data.matches || []);
  },

  decideDemandMatch(matchId, demandId, decision, accessToken) {
    const token = accessToken || (this.findCustomerDemandAccess(demandId) || {}).accessToken;
    if (!token && !this.isLoggedIn()) return this.requireLogin();
    return this.requestBackend(`miniprogram/demand-matches/${matchId}/decision`, 'POST', {
      demandId,
      decision
    }, token ? { 'X-Demand-Access-Token': token } : {});
  },

  resolveImageForDisplay,

  getServiceModulesByType(moduleType) {
    return (this.globalData.serviceModules || [])
      .filter((item) => item && item.visible !== false && item.moduleType === moduleType)
      .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0));
  },

  getServiceTypeNames(currentValue) {
    const names = this.getServiceModulesByType('service')
      .map((item) => item.title || item.targetValue || item.label)
      .filter(Boolean);
    if (currentValue && !names.includes(currentValue)) {
      names.unshift(currentValue);
    }
    return names;
  },

  loadMyRecords() {
    if (!this.isLoggedIn()) return Promise.resolve();
    if (this.privateRequest) return this.privateRequest;
    const token = this.globalData.authToken;
    const request = this.requestBackend('miniprogram/me').then((data) => {
      if (token !== this.globalData.authToken || request !== this.privateRequest) return;
      const user = this.globalData.authUser;
      const customer = user && user.role === 'customer';
      const worker = user && user.role === 'ayi';
      if (data.ok !== true || !(customer || worker) || (customer
        ? !Array.isArray(data.appointments) || !Array.isArray(data.demands)
        : !Array.isArray(data.applications) || data.profile === undefined)) {
        throw new Error('个人记录返回不完整');
      }
      const demands = customer ? data.demands.map(normalizeDemand) : [];
      this.globalData.appointments = customer ? data.appointments : [];
      this.globalData.applications = worker ? data.applications : [];
      this.globalData.ayiProfile = worker ? data.profile : null;
      this.globalData.certUploadEnabled = worker && data.certUploadEnabled === true;
      this.globalData.demands = demands;
      this.globalData.accountError = '';
    }).catch(() => {
      if (token === this.globalData.authToken && request === this.privateRequest) {
        this.globalData.accountError = '个人记录读取失败，点击重试';
      }
    }).then(() => {
      if (request === this.privateRequest) this.privateRequest = null;
    });
    this.privateRequest = request;
    return request;
  },

  loadBackendData(options = {force:true}) {
    return Promise.all([this.loadCatalog(options), this.loadMyRecords()]).then(([data]) => data);
  },

  loadCatalog(options) {
    if (this.catalogRequest) return this.catalogRequest;
    if (!options?.force && this.catalogCache && Date.now() < this.catalogCache.expiresAt) {
      return Promise.resolve(this.catalogCache.data);
    }
    const path = options && options.force
      ? `miniprogram?_=${Date.now()}`
      : 'miniprogram';
    const request = this.requestBackend(path)
      .then((data) => {
        if (!data || data.source !== 'postgres' || data.databaseUnavailable ||
            !['ayis', 'demands', 'stores', 'serviceModules', 'banners'].every((key) => Array.isArray(data[key]))) {
          throw new Error('服务数据不可用');
        }
        if (network.local) data = localCatalog(data);
        const backendAyis = data.ayis.map(normalizeAyi);
        const backendDemands = (data.demands || []).map(normalizeDemand);
        const backendStores = (data.stores || []).map(normalizeStore);
        this.globalData.backendReady = true;
        this.globalData.backendSource = data.source || 'unknown';
        this.globalData.backendAyis = backendAyis;
        this.globalData.backendDemands = backendDemands;
        this.globalData.backendStores = backendStores;
        this.globalData.ayis = backendAyis;
        this.globalData.serviceModules = normalizeServiceModules(data.serviceModules);
        this.globalData.banners = data.banners || [];
        this.globalData.companyProfile = normalizeCompanyProfile(data.companyProfile);
        this.globalData.backendError = '';
        logStoreSource(this.globalData.backendSource, backendStores);
        this.catalogCache = { data, expiresAt: Date.now() + 60_000 };
        return data;
      })
      .catch((error) => {
        this.catalogCache = null;
        this.globalData.backendReady = false;
        this.globalData.backendSource = 'backend-error';
        this.globalData.backendError = '服务暂时不可用，请稍后重试';
        this.globalData.backendAyis = [];
        this.globalData.ayis = [];
        this.globalData.backendDemands = [];
        this.globalData.backendStores = [];
        this.globalData.serviceModules = normalizeServiceModules([]);
        this.globalData.banners = [];
        this.globalData.companyProfile = normalizeCompanyProfile(null);
        console.warn(`[stores] source=backend-error error=${error && error.message ? error.message : 'unknown'}`);
        logStoreSource('backend-error', this.globalData.backendStores);
        return null;
      })
      .finally(() => {
        if (this.catalogRequest === request) this.catalogRequest = null;
      });
    this.catalogRequest = request;
    return request;
  },

  setRole(role) {
    if (!role && this.isLoggedIn()) {
      this.requestBackend('auth/logout', 'POST').catch(() => {});
      this.clearAuth();
    }
    this.globalData.role = role;
    this.globalData.currentIdentity = role;
    wx.setStorageSync(ROLE_KEY, role);
  },

  submitRecord(path, body) {
    if (!this.isLoggedIn()) return this.requireLogin();
    const role = this.globalData.authUser && this.globalData.authUser.role;
    const required = { appointments: 'customer', demands: 'customer', 'ayi-profile': 'ayi', applications: 'ayi' };
    if (!required[path] || role !== required[path]) {
      return Promise.reject(new Error('请切换到对应身份后重试'));
    }
    const keyed = path === 'demands' || path === 'appointments';
    let pending;
    let submission;
    if (keyed) {
      this.pendingSubmissions ||= new Map();
      pending = this.pendingSubmissions;
      const fingerprint = JSON.stringify([this.globalData.authUser.id, path, body]);
      submission = pending.get(path);
      if (!submission || submission.fingerprint !== fingerprint) {
        const requestKey = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
          const digit = Math.floor(Math.random() * 16);
          return (char === 'x' ? digit : (digit & 3) | 8).toString(16);
        });
        submission = { fingerprint, requestKey };
        pending.set(path, submission);
      }
    }
    const payload = keyed ? { ...body, requestKey: submission.requestKey } : body;
    return this.requestBackend(`miniprogram/${path}`, 'POST', payload).then((saved) => {
      if (!saved.id && !saved.demandId) throw new Error('没有收到提交确认，请先核对个人记录');
      if (keyed && pending.get(path) === submission) pending.delete(path);
      // A read begun before this write must not overwrite its result.
      this.privateRequest = null;
      return saved;
    });
  },

  addAppointment(appointment) {
    return this.submitRecord('appointments', appointment).then((saved) => {
      this.globalData.appointments = [saved, ...this.globalData.appointments.filter((item) => Number(item.id) !== Number(saved.id))];
      return saved;
    });
  },

  addDemand(demand) {
    return this.submitRecord('demands', demand).then((result) => {
      if (!result.demand || !result.demandId) throw new Error('请先核对需求记录');
      const saved = normalizeDemand(result.demand);
      this.saveCustomerDemandAccess(result.demandId, result.accessToken);
      this.globalData.demands = [saved, ...this.globalData.demands.filter((item) => Number(item.id) !== Number(saved.id))];
      this.requestNotificationSubscriptions(['demand_status', 'appointment']);
      return result;
    });
  },

  saveAyiProfile(profile) {
    return this.submitRecord('ayi-profile', profile).then((saved) => {
      this.globalData.ayiProfile = saved;
      return saved;
    });
  },

  addApplication(application) {
    return this.submitRecord('applications', { demandId: application.demandId }).then((saved) => {
      this.globalData.applications = [saved, ...this.globalData.applications];
      this.requestNotificationSubscriptions(['application_result']);
      return saved;
    });
  }
});
