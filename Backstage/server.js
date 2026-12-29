const http = require('http');
const fs = require('fs');
const path = require('path');
const { gzip } = require('zlib');
const { promisify } = require('util');
const gzipAsync = promisify(gzip);
const db = require('./db');
const registrations = require('./repositories/registrations');
const teachers = require('./repositories/teachers');
const teamPreview = require('./repositories/teamPreview');
const accessControl = require('./accessControl');
const authRepository = require('./repositories/authRepository');
const backstageRepository = require('./repositories/backstageRepository');
const companyProfileRepository = require('./repositories/companyProfileRepository');
const mini = require('./repositories/miniBusinessRepository');
const miniprogramAuthRepository = require('./repositories/miniprogramAuthRepository');
const notificationRepository = require('./repositories/notificationRepository');
const ayiAvailabilityRepository = require('./repositories/ayiAvailabilityRepository');
const demandFollowUpRepository = require('./repositories/demandFollowUpRepository');
const demandMatchRepository = require('./repositories/demandMatchRepository');
const resourceRepository = require('./repositories/resourceRepository');
const serviceCatalogRepository = require('./repositories/serviceCatalogRepository');

const PORT = Number(process.env.PORT || 5177);
const HOST = process.env.HOST || '127.0.0.1';
const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const STORE_UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads', 'stores');
const SERVICE_UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads', 'service-modules');
const loginAttempts = new Map();
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 10;
const SERVICE_MODULE_TYPES = new Set(['highlight', 'service', 'shortcut']);

const contentTypes = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif'
};

function getServiceModuleTypeFromQuery(req) {
  const query = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`).searchParams;
  const moduleType = query.get('moduleType');
  if (!moduleType) return '';
  return SERVICE_MODULE_TYPES.has(moduleType) ? moduleType : '__invalid__';
}

function send(res, status, body, type = 'application/json; charset=utf-8', extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': type,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Demand-Access-Token',
    ...extraHeaders
  });
  if (Buffer.isBuffer(body) || typeof body === 'string') {
    res.end(body);
    return;
  }
  res.end(JSON.stringify(body));
}

function sendCsv(res, filename, content) {
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`,
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Demand-Access-Token'
  });
  res.end(content);
}

function readBody(req, limit = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let raw = '';
    let size = 0;
    req.setEncoding('utf8');
    req.on('error', reject);
    req.on('data', (chunk) => {
      if (size > limit) return;
      size += Buffer.byteLength(chunk);
      if (size > limit) {
        raw = '';
        reject(new mini.MiniError('提交内容过大', 413));
        return;
      }
      raw += chunk;
    });
    req.on('end', () => {
      if (size > limit) return;
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function readDemandAccessToken(req) {
  const token = req.headers['x-demand-access-token'];
  return Array.isArray(token) ? token[0] : token;
}

function auditQueryFromSearchParams(searchParams) {
  return {
    page: searchParams.get('page'),
    pageSize: searchParams.get('pageSize'),
    limit: searchParams.get('limit'),
    actor: searchParams.get('actor'),
    role: searchParams.get('role'),
    action: searchParams.get('action'),
    entityType: searchParams.get('entityType'),
    startTime: searchParams.get('startTime'),
    endTime: searchParams.get('endTime'),
    keyword: searchParams.get('keyword')
  };
}

function csvSafeCell(value) {
  let text = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  if (/^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }
  return `"${text.replace(/"/g, '""')}"`;
}

function auditLogsToCsv(rows) {
  const headers = ['操作时间', '操作人', '角色', '操作类型', '模块', '对象ID', '操作摘要', '修改前', '修改后'];
  const lines = [headers.map(csvSafeCell).join(',')].concat(rows.map((row) => [
    row.createdAt || '',
    row.actor || 'system',
    row.actorRole || '',
    row.action || '',
    row.entityType || row.resourceType || '',
    row.resourceId || '',
    row.afterSummary || row.beforeSummary || '',
    row.beforeData || null,
    row.afterData || null
  ].map(csvSafeCell).join(',')));
  return `\ufeff${lines.join('\r\n')}`;
}

const exportInfoTypes = {
  demands: { resource: 'demands', label: '\u5ba2\u6237\u9700\u6c42', filename: '\u5ba2\u6237\u9700\u6c42' },
  ayis: { resource: 'ayis', label: '\u963f\u59e8\u4fe1\u606f', filename: '\u963f\u59e8\u4fe1\u606f' },
  appointments: { resource: 'appointments', label: '\u9762\u8bd5\u5b89\u6392', filename: '\u9762\u8bd5\u5b89\u6392' },
  appointmentRecords: { resource: 'appointments', label: '\u9884\u7ea6\u8bb0\u5f55', filename: '\u9884\u7ea6\u8bb0\u5f55' }
};

function exportInfoQueryFromSearchParams(searchParams) {
  return {
    type: searchParams.get('type') || 'demands',
    preset: searchParams.get('preset') || 'today',
    startDate: searchParams.get('startDate') || '',
    endDate: searchParams.get('endDate') || '',
    status: searchParams.get('status') || '',
    serviceType: searchParams.get('serviceType') || '',
    store: searchParams.get('store') || '',
    operator: searchParams.get('operator') || '',
    interviewMethod: searchParams.get('interviewMethod') || '',
    page: Number(searchParams.get('page') || 1),
    pageSize: Math.min(Math.max(Number(searchParams.get('pageSize') || 20), 1), 100)
  };
}

function dateOnly(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value).slice(0, 10);
  return date.toISOString().slice(0, 10);
}

function exportInfoDateLabel(filters) {
  if (!filters.startDate && !filters.endDate) return '\u5168\u90e8';
  if (filters.startDate && filters.endDate) return `${filters.startDate}_\u81f3_${filters.endDate}`;
  return filters.startDate || filters.endDate || '\u5168\u90e8';
}

function recordMatchesExportFilters(record, filters) {
  const created = dateOnly(record.createdAt);
  if (filters.startDate && created && created < filters.startDate) return false;
  if (filters.endDate && created && created > filters.endDate) return false;
  if (filters.status && record.status !== filters.status) return false;
  if (filters.serviceType && record.serviceType !== filters.serviceType) return false;
  if (filters.interviewMethod && record.interviewMethod !== filters.interviewMethod) return false;
  if (filters.store) {
    const storeText = String(record.storeName || record.storeId || record.district || record.address || '').toLowerCase();
    if (!storeText.includes(String(filters.store).toLowerCase())) return false;
  }
  if (filters.operator) {
    const operatorText = String(record.consultant || record.source || record.assignedOperatorName || '').toLowerCase();
    if (!operatorText.includes(String(filters.operator).toLowerCase())) return false;
  }
  return true;
}

function exportInfoRowsToCsv(type, rows) {
  const headersByType = {
    demands: ['\u5ba2\u6237\u59d3\u540d', '\u624b\u673a\u53f7', '\u670d\u52a1\u7c7b\u578b', '\u5730\u5740', '\u9884\u7b97', '\u9700\u6c42\u72b6\u6001', '\u8d1f\u8d23\u4eba/\u987e\u95ee', '\u521b\u5efa\u65e5\u671f'],
    ayis: ['\u963f\u59e8\u59d3\u540d', '\u624b\u673a\u53f7', '\u670d\u52a1\u7c7b\u578b', '\u72b6\u6001', '\u6240\u5c5e\u95e8\u5e97', '\u5f55\u5165\u6765\u6e90', '\u5f55\u5165\u65e5\u671f'],
    appointments: ['\u5ba2\u6237\u59d3\u540d', '\u624b\u673a\u53f7', '\u9884\u7ea6\u963f\u59e8', '\u670d\u52a1\u7c7b\u578b', '\u9762\u8bd5\u65f6\u95f4', '\u9762\u8bd5\u65b9\u5f0f', '\u9762\u8bd5\u72b6\u6001', '\u9762\u8bd5\u7ed3\u679c', '\u4e0b\u4e00\u6b65', '\u521b\u5efa\u65e5\u671f'],
    appointmentRecords: ['\u5ba2\u6237\u59d3\u540d', '\u624b\u673a\u53f7', '\u9884\u7ea6\u963f\u59e8', '\u670d\u52a1\u7c7b\u578b', '\u9762\u8bd5\u65f6\u95f4', '\u9762\u8bd5\u65b9\u5f0f', '\u9762\u8bd5\u72b6\u6001', '\u5907\u6ce8', '\u521b\u5efa\u65e5\u671f']
  };
  const rowValues = {
    demands: (row) => [row.customerName, row.phone, row.serviceType, `${row.city || ''} ${row.address || ''}`.trim(), row.budget, row.status, row.assignedOperatorName || row.consultant, dateOnly(row.createdAt)],
    ayis: (row) => [row.name, row.phone, row.serviceType, row.status, row.storeName || row.storeId || '', row.source, dateOnly(row.createdAt)],
    appointments: (row) => [row.customerName, row.phone, row.ayiName, row.serviceType, row.date, row.interviewMethod, row.status, row.interviewResult, row.nextStep, dateOnly(row.createdAt)],
    appointmentRecords: (row) => [row.customerName, row.phone, row.ayiName, row.serviceType, row.date, row.interviewMethod, row.status, row.note, dateOnly(row.createdAt)]
  };
  const headers = headersByType[type] || headersByType.demands;
  const mapper = rowValues[type] || rowValues.demands;
  const lines = [headers.map(csvSafeCell).join(',')].concat(rows.map((row) => mapper(row).map(csvSafeCell).join(',')));
  return `\ufeff${lines.join('\r\n')}`;
}
function timestampForFilename() {
  const now = new Date();
  const date = now.toISOString().slice(0, 10);
  const time = now.toTimeString().slice(0, 8).replace(/:/g, '');
  return `${date}_${time}`;
}

function getRequestOrigin(req) {
  if (process.env.PUBLIC_ORIGIN) return process.env.PUBLIC_ORIGIN.replace(/\/$/, '');
  const protocol = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const host = req.headers.host || `localhost:${PORT}`;
  return `${protocol}://${host}`;
}

function isDataImage(value) {
  return typeof value === 'string' && /^data:image\/[a-zA-Z0-9.+-]+;base64,/.test(value);
}

function imageExtension(mime) {
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  return 'png';
}

function saveUploadImage(dataUrl, uploadDir, urlPrefix, filePrefix, recordId, fieldName) {
  const match = String(dataUrl).match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([\s\S]+)$/);
  if (!match) {
    throw new Error('Invalid image data URL');
  }

  const mime = match[1];
  const base64 = match[2].replace(/\s/g, '');
  const buffer = Buffer.from(base64, 'base64');
  if (!buffer.length) {
    throw new Error('Uploaded image is empty');
  }

  fs.mkdirSync(uploadDir, { recursive: true });
  const ext = imageExtension(mime);
  const safeField = String(fieldName || 'image').replace(/[^a-zA-Z0-9_-]/g, '-');
  const filename = `${filePrefix}-${recordId || 'new'}-${safeField}-${Date.now()}-${Math.random().toString(16).slice(2, 8)}.${ext}`;
  const filePath = path.join(uploadDir, filename);
  fs.writeFileSync(filePath, buffer);
  return `${urlPrefix}/${filename}`;
}

function saveStoreImage(dataUrl, storeId, fieldName) {
  const safeField = fieldName === 'managerImage' ? 'manager' : 'image';
  return saveUploadImage(dataUrl, STORE_UPLOAD_DIR, '/uploads/stores', 'store', storeId, safeField);
}

function saveServiceModuleImage(dataUrl, moduleId, fieldName) {
  return saveUploadImage(dataUrl, SERVICE_UPLOAD_DIR, '/uploads/service-modules', 'service-module', moduleId, fieldName);
}

function normalizeUploadUrl(value, req) {
  if (typeof value !== 'string') return value;
  const origin = getRequestOrigin(req);
  if (value.startsWith(`${origin}/uploads/`)) {
    return value.slice(origin.length);
  }
  return value;
}

function prepareStoreImagePayload(req, payload, id) {
  const next = Object.assign({}, payload);
  ['image', 'managerImage'].forEach((key) => {
    if (!(key in next)) return;
    if (isDataImage(next[key])) {
      next[key] = saveStoreImage(next[key], id, key);
      return;
    }
    next[key] = normalizeUploadUrl(next[key], req);
  });
  return next;
}

function prepareServiceModuleImagePayload(req, payload, id) {
  const next = Object.assign({}, payload);
  ['image', 'iconImage'].forEach((key) => {
    if (!(key in next)) return;
    if (isDataImage(next[key])) {
      next[key] = saveServiceModuleImage(next[key], id, key);
      return;
    }
    next[key] = normalizeUploadUrl(next[key], req);
  });
  return next;
}

function expandUploadUrl(req, value) {
  if (typeof value === 'string') value = value.replace(/^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?=\/uploads\/)/i, '');
  if (typeof value === 'string' && value.startsWith('/uploads/')) {
    return `${getRequestOrigin(req)}${value}`;
  }
  return value;
}

function expandStoreImages(req, store) {
  if (!store || typeof store !== 'object') return store;
  return Object.assign({}, store, {
    image: expandUploadUrl(req, store.image),
    managerImage: expandUploadUrl(req, store.managerImage)
  });
}

function expandServiceModuleImages(req, item) {
  if (!item || typeof item !== 'object') return item;
  return Object.assign({}, item, {
    image: expandUploadUrl(req, item.image),
    iconImage: expandUploadUrl(req, item.iconImage)
  });
}

function expandResourceImages(req, resource, value) {
  if (resource === 'stores') {
    if (Array.isArray(value)) return value.map((item) => expandStoreImages(req, item));
    return expandStoreImages(req, value);
  }
  if (resource === 'serviceModules') {
    if (Array.isArray(value)) return value.map((item) => expandServiceModuleImages(req, item));
    return expandServiceModuleImages(req, value);
  }
  return value;
}

function expandMiniprogramImages(req, data) {
  return Object.assign({}, data, {
    companyProfile: Object.assign({}, data.companyProfile, {
      companyLogo: expandUploadUrl(req, data.companyProfile.companyLogo)
    }),
    banners: (data.banners || []).map((item) => Object.assign({}, item, { image: expandUploadUrl(req, item.image) })),
    stores: (data.stores || []).map((item) => expandStoreImages(req, item)),
    serviceModules: (data.serviceModules || []).map((item) => expandServiceModuleImages(req, item))
  });
}

function getClientIp(req) {
  return String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '')
    .split(',')[0]
    .trim()
    .replace(/^::ffff:/, '');
}

function getBearerToken(req) {
  const header = req.headers.authorization || '';
  const match = String(header).match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

function checkLoginRateLimit(identifier, ipAddress) {
  const key = `${ipAddress || 'unknown'}:${String(identifier || '').toLowerCase()}`;
  const now = Date.now();
  const current = loginAttempts.get(key) || { count: 0, resetAt: now + LOGIN_WINDOW_MS };
  if (current.resetAt <= now) {
    current.count = 0;
    current.resetAt = now + LOGIN_WINDOW_MS;
  }
  current.count += 1;
  loginAttempts.set(key, current);
  if (current.count > LOGIN_MAX_ATTEMPTS) {
    const error = new authRepository.AuthError('RATE_LIMITED', 'Too many login attempts. Try again later.', 429);
    throw error;
  }
}

function clearLoginRateLimit(identifier, ipAddress) {
  const key = `${ipAddress || 'unknown'}:${String(identifier || '').toLowerCase()}`;
  loginAttempts.delete(key);
}

async function getCurrentUser(req) {
  const token = getBearerToken(req);
  if (!token) return null;
  return authRepository.getUserByToken(token);
}

function sendAuthError(res, error) {
  send(res, error.status || 401, {
    ok: false,
    code: error.code || 'AUTH_ERROR',
    error: error.message || 'Authentication failed'
  });
}

function sendApiError(res, error, fallbackMessage = 'Request failed') {
  sendError(res, error.status || 400, fallbackMessage, error.message);
}

function requireAccountsAccess(res, user) {
  const authz = accessControl.canAccessModule(user, 'accounts');
  if (!authz.ok) {
    send(res, authz.status, { ok: false, error: authz.message });
    return false;
  }
  return true;
}

function isFirstPasswordChangeAllowed(resource, parts, method) {
  if (resource !== 'auth') return false;
  const action = parts[2];
  return (action === 'me' && method === 'GET')
    || (action === 'logout' && method === 'POST')
    || (action === 'change-password' && method === 'POST');
}

async function emitResourceNotifications(resource, record, before = null) {
  try {
    await db.transaction(async (client) => {
      if (resource === 'appointments') {
        const title = before ? '面试安排已更新' : '新面试已安排';
        const summary = `${record.date || '待确认时间'} ${record.interviewMethod || ''}`.trim();
        await notificationRepository.notifyCustomer(client, record.createdByAccountId, record.phone, {
          messageType: before && record.status === '已取消' ? 'interview_cancelled' : 'interview_updated',
          title,
          summary: summary || '请进入小程序查看面试安排。',
          entityType: 'appointments',
          entityId: record.id,
          pagePath: '/pages/messages/messages',
          dedupeKey: `appointment-notice:${record.id}:${record.updatedAt || Date.now()}`,
          channels: ['in_app', 'wechat_subscription']
        });
        if (record.ayiId) {
          const ayiResult = await client.query('SELECT phone FROM ayis WHERE id = $1', [Number(record.ayiId)]);
          const ayiPhone = ayiResult.rows[0] && ayiResult.rows[0].phone;
          await notificationRepository.notifyWorker(client, 'ayis', record.ayiId, ayiPhone, {
            messageType: before && record.status === '已取消' ? 'interview_cancelled' : 'interview_updated',
            title,
            summary: summary || '请进入小程序查看面试安排。',
            entityType: 'appointments',
            entityId: record.id,
            pagePath: '/pages/messages/messages',
            dedupeKey: `appointment-ayi-notice:${record.id}:${record.updatedAt || Date.now()}`,
            channels: ['in_app', 'wechat_subscription']
          });
        }
        await notificationRepository.notifyBackstage(client, {
          messageType: 'new_interview',
          title,
          summary: `${record.customerName || '客户'} ${summary || ''}`.trim(),
          entityType: 'appointments',
          entityId: record.id,
          pagePath: '/pages/messages/messages',
          dedupeKey: `appointment-backstage:${record.id}:${record.updatedAt || Date.now()}`
        });
        await notificationRepository.scheduleInterviewReminders(client, record);
      }

      if (resource === 'applications') {
        await notificationRepository.notifyWorker(client, 'applications', record.id, record.ayiPhone, {
          messageType: before ? 'application_status_changed' : 'application_submitted',
          title: before ? '接单申请状态变化' : '申请已提交',
          summary: before ? `您的申请状态已更新为：${record.status || '-'}` : '您的接单申请已提交，请等待工作人员处理。',
          entityType: 'applications',
          entityId: record.id,
          pagePath: '/pages/my-applications/my-applications',
          dedupeKey: `application-notice:${record.id}:${record.status || 'created'}:${record.updatedAt || Date.now()}`,
          channels: ['in_app', 'wechat_subscription']
        });
        if (!before) {
          await notificationRepository.notifyBackstage(client, {
            messageType: 'new_application',
            title: '新阿姨申请',
            summary: `${record.ayiName || '阿姨'} 提交了接单申请。`,
            entityType: 'applications',
            entityId: record.id,
            pagePath: '/pages/messages/messages',
            dedupeKey: `new-application:${record.id}`
          });
        }
      }

      if (resource === 'ayis') {
        if (!before) {
          await notificationRepository.notifyBackstage(client, {
            messageType: 'ayi_review_pending',
            title: '阿姨资料待审核',
            summary: `${record.name || '阿姨'} 提交或录入了资料。`,
            entityType: 'ayis',
            entityId: record.id,
            pagePath: '/pages/messages/messages',
            dedupeKey: `ayi-review-pending:${record.id}`
          });
        } else if (before.status !== record.status) {
          await notificationRepository.notifyWorker(client, 'ayis', record.id, record.phone, {
            messageType: 'review_result',
            title: '资料审核结果更新',
            summary: `您的资料审核状态已更新为：${record.status || '-'}`,
            entityType: 'ayis',
            entityId: record.id,
            pagePath: '/pages/ayi-profile/ayi-profile',
            dedupeKey: `ayi-review-result:${record.id}:${record.status || ''}:${record.updatedAt || Date.now()}`,
            channels: ['in_app', 'wechat_subscription']
          });
        }
      }

      if (resource === 'demands' && before && before.status !== record.status) {
        await notificationRepository.notifyCustomer(client, record.createdByAccountId, record.phone, {
          messageType: 'demand_status_changed',
          title: '需求状态变化',
          summary: `您的需求状态已更新为：${record.status || '-'}`,
          entityType: 'demands',
          entityId: record.id,
          pagePath: '/pages/demand-detail/demand-detail',
          pageParams: { id: record.id },
          dedupeKey: `demand-status:${record.id}:${record.status || ''}:${record.updatedAt || Date.now()}`,
          channels: ['in_app', 'wechat_subscription']
        });
      }
    });
  } catch (error) {
    console.warn('[notifications] emit failed');
  }
}

function requireBackstageUser(user) {
  if (!accessControl.canUseBackstage(user)) {
    const error = new Error('Backstage role required');
    error.status = user ? 403 : 401;
    throw error;
  }
}

function requireBackstageResource(user, resource, method = 'GET') {
  const authz = accessControl.canAccessResource(user, resource, method);
  if (!authz.ok) {
    const error = new Error(authz.message || 'Permission denied');
    error.status = authz.status || 403;
    throw error;
  }
}

async function requireScopedRecord(user, resource, id, write = false) {
  const record = await resourceRepository.findById(resource, id);
  if (!accessControl.canAccessRecord(user, resource, record)) {
    throw Object.assign(new Error('Permission denied'), { status: 403 });
  }
  if (write && resource === 'ayis' && user.role === 'store_staff' &&
      record.currentOwnerAccountId && Number(record.currentOwnerAccountId) !== Number(user.id)) {
    throw Object.assign(new Error('阿姨档案由其他老师维护'), { status: 403, safe: true });
  }
}

function nextId(list) {
  return list.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

function countBy(list, key) {
  return list.reduce((result, item) => {
    const value = item[key] || '未填写';
    result[value] = (result[value] || 0) + 1;
    return result;
  }, {});
}

function makeDashboard(data) {
  const today = (data.analytics && data.analytics.today) || {};
  const ayis = data.ayis || [];
  const demands = data.demands || [];
  const appointments = data.appointments || [];
  const applications = data.applications || [];
  const orders = data.orders || [];

  return {
    cards: [
      { label: '今日客户点击', value: today.customerClicks || 0, note: '后续接小程序埋点' },
      { label: '今日阿姨点击', value: today.ayiClicks || 0, note: '后续接小程序埋点' },
      { label: '今日客户信息量', value: today.customerLeads || demands.length, note: '客户需求数量' },
      { label: '今日阿姨信息量', value: today.ayiLeads || ayis.length, note: '阿姨资料数量' },
      { label: '后台发布客户量', value: demands.filter((item) => item.source === '后台录入').length, note: '员工录入需求' },
      { label: '后台发布阿姨量', value: ayis.filter((item) => item.source === '后台录入').length, note: '员工录入阿姨' },
      { label: '预约面试', value: appointments.length, note: '累计预约' },
      { label: '接单申请', value: applications.length, note: '阿姨申请记录' },
      { label: '订单数量', value: orders.length, note: '累计订单' }
    ],
    tables: [
      {
        title: '客户需求状态',
        rows: Object.entries(countBy(demands, 'status')).map(([name, value]) => ({ name, value }))
      },
      {
        title: '阿姨审核状态',
        rows: Object.entries(countBy(ayis, 'status')).map(([name, value]) => ({ name, value }))
      },
      {
        title: '服务类型分布',
        rows: Object.entries(countBy(demands.concat(ayis), 'serviceType')).map(([name, value]) => ({ name, value }))
      },
      {
        title: '订单服务状态',
        rows: Object.entries(countBy(orders, 'status')).map(([name, value]) => ({ name, value }))
      }
    ]
  };
}

function serveStatic(req, res) {
  const pathname = req.url.split('?')[0];
  const requestPath = pathname === '/' ? '/index.html' : pathname;
  const safePath = path.normalize(requestPath).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    return;
  }

  const ext = path.extname(filePath);
  send(res, 200, fs.readFileSync(filePath), contentTypes[ext] || 'text/plain; charset=utf-8');
}

async function handleAuth(req, res, parts, currentUser) {
  const action = parts[2];
  try {
    if (action === 'login' && req.method === 'POST') {
      const body = await readBody(req);
      const ipAddress = getClientIp(req);
      checkLoginRateLimit(body.identifier || body.username || body.phone, ipAddress);
      const result = await authRepository.login({
        identifier: body.identifier || body.username || body.phone,
        password: body.password,
        ipAddress,
        userAgent: req.headers['user-agent'] || null
      });
      clearLoginRateLimit(body.identifier || body.username || body.phone, ipAddress);
      send(res, 200, Object.assign({ ok: true }, result));
      return;
    }

    if (['wechat-login', 'wechatLogin'].includes(action) && req.method === 'POST') {
      const body = await readBody(req, 8192);
      const ipAddress = getClientIp(req);
      checkLoginRateLimit(`wechat:${body.code || ''}`, ipAddress);
      const result = await miniprogramAuthRepository.loginWithWechat({
        code: body.code,
        role: body.role,
        source: body.source || 'miniprogram',
        ipAddress,
        userAgent: req.headers['user-agent'] || null
      });
      clearLoginRateLimit(`wechat:${body.code || ''}`, ipAddress);
      send(res, 200, Object.assign({ ok: true }, result));
      return;
    }

    if (['wechat-phone-login', 'wechat-phone', 'wechatPhoneLogin'].includes(action) && req.method === 'POST') {
      const body = await readBody(req, 8192);
      const ipAddress = getClientIp(req);
      checkLoginRateLimit(`wechat-phone:${body.phoneCode || ''}`, ipAddress);
      const result = await miniprogramAuthRepository.loginWithWechatPhone({
        loginCode: body.loginCode || body.code,
        phoneCode: body.phoneCode,
        role: body.role,
        source: body.source || 'miniprogram',
        ipAddress,
        userAgent: req.headers['user-agent'] || null
      });
      clearLoginRateLimit(`wechat-phone:${body.phoneCode || ''}`, ipAddress);
      send(res, 200, Object.assign({ ok: true }, result));
      return;
    }

    if (currentUser && currentUser.mustChangePassword && !isFirstPasswordChangeAllowed('auth', parts, req.method)) {
      send(res, 403, {
        ok: false,
        code: 'PASSWORD_CHANGE_REQUIRED',
        error: 'Password change required'
      });
      return;
    }

    if (action === 'miniprogram-users' && req.method === 'GET') {
      if (!requireAccountsAccess(res, currentUser)) return;
      send(res, 200, {
        ok: true,
        users: await miniprogramAuthRepository.listMiniprogramUsers()
      });
      return;
    }

    if (action === 'logout' && req.method === 'POST') {
      await authRepository.logout(getBearerToken(req), currentUser);
      send(res, 200, { ok: true });
      return;
    }

    if (action === 'me' && req.method === 'GET') {
      if (!currentUser) {
        send(res, 401, { ok: false, error: 'Login required' });
        return;
      }
      send(res, 200, {
        ok: true,
        user: currentUser,
        allowedResources: accessControl.allowedResourcesForUser(currentUser),
        canUseBackstage: accessControl.canUseBackstage(currentUser)
      });
      return;
    }

    if (action === 'change-password' && req.method === 'POST') {
      if (!currentUser) {
        send(res, 401, { ok: false, error: 'Login required' });
        return;
      }
      const body = await readBody(req);
      const user = await authRepository.changePassword(
        currentUser,
        body.currentPassword,
        body.newPassword,
        body.confirmPassword
      );
      send(res, 200, { ok: true, user });
      return;
    }

    if (action === 'profile' && req.method === 'PUT') {
      if (!currentUser) {
        send(res, 401, { ok: false, error: 'Login required' });
        return;
      }
      const body = await readBody(req);
      const user = await authRepository.updateOwnProfile(currentUser, body);
      send(res, 200, { ok: true, user });
      return;
    }

    if (action === 'staff-accounts') {
      if (!requireAccountsAccess(res, currentUser)) return;
      if (req.method === 'GET' && parts.length === 3) {
        const accounts = await authRepository.listStaffAccounts(currentUser);
        send(res, 200, { ok: true, accounts });
        return;
      }
      if (req.method === 'POST' && parts.length === 3) {
        const body = await readBody(req);
        const account = await authRepository.createStaffAccount(body, currentUser);
        send(res, 201, { ok: true, account });
        return;
      }

      const targetUserId = parts[3] ? Number(parts[3]) : null;
      const operation = parts[4];
      if (!targetUserId || !operation || req.method !== 'POST') {
        if (targetUserId && !operation && req.method === 'PUT') {
          const body = await readBody(req);
          const account = await authRepository.updateStaffAccount(targetUserId, body, currentUser);
          send(res, 200, { ok: true, account });
          return;
        }
        send(res, 404, { ok: false, error: 'Unknown staff account action' });
        return;
      }

      if (parts.length === 5 && ['approve', 'reject', 'resubmit'].includes(operation)) {
        const body = await readBody(req, 8192);
        if (!body || typeof body !== 'object' || Array.isArray(body)) return sendError(res, 400, '审批表单格式有误');
        const account = operation === 'resubmit'
          ? await authRepository.updateStaffAccount(targetUserId, body, currentUser, true)
          : await authRepository.decideStaffApproval(targetUserId, operation === 'approve' ? 'approved' : 'rejected', body.reason, currentUser);
        send(res, 200, { ok: true, account });
        return;
      }

      if (operation === 'reset-password') {
        const account = await authRepository.resetStaffPassword(targetUserId, currentUser);
        send(res, 200, { ok: true, account });
        return;
      }
      if (operation === 'disable') {
        const account = await authRepository.disableStaffAccount(targetUserId, currentUser);
        send(res, 200, { ok: true, account });
        return;
      }
      if (operation === 'unlock' || operation === 'enable') {
        const account = await authRepository.unlockStaffAccount(targetUserId, currentUser);
        send(res, 200, { ok: true, account });
        return;
      }
      if (operation === 'force-logout') {
        const account = await authRepository.forceLogoutStaffAccount(targetUserId, currentUser);
        send(res, 200, { ok: true, account });
        return;
      }

      send(res, 404, { ok: false, error: 'Unknown staff account action' });
      return;
    }

    send(res, 404, { ok: false, error: '未知认证接口，请确认后台服务已重启到最新版本' });
  } catch (error) {
    if (error instanceof authRepository.AuthError) {
      sendAuthError(res, error);
      return;
    }
    if (action === 'staff-accounts' && [400, 403].includes(error.status)) {
      sendError(res, error.status, error.status === 403 ? '无权管理该账号' : '员工资料不完整');
      return;
    }
    sendError(res, 500, '登录服务暂时不可用');
  }
}

async function handleMiniBusiness(req, res, parts, user) {
  const action = parts[2];
  if (user && !['customer', 'ayi'].includes(user.role)) throw new mini.MiniError('请使用小程序账号', 403);
  if (getBearerToken(req) && !user) throw new mini.MiniError('登录已过期，请重新登录', 401);
  if (parts.length === 3 && req.method === 'GET' && action === 'me') {
    return send(res, 200, { ok: true, ...await mini.mine(user) });
  }
  if (parts.length === 3 && req.method === 'POST') {
    if (!user) throw new mini.MiniError('请先登录', 401);
    const body = await readBody(req, 32768);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new mini.MiniError('表单格式有误');
    if (action === 'teacher-call') {
      if (user.role !== 'customer') throw new mini.MiniError('请使用客户账号',403);
      if (!Number.isSafeInteger(body.teacherId)) throw new mini.MiniError('老师编号无效');
      const {rows:[company]} = await db.query('SELECT customer_service_phone FROM company_profile WHERE id=1');
      const phone = await registrations.servicePhone(company?.customer_service_phone);
      if (!phone) throw new mini.MiniError('总部电话暂未配置',409);
      await teachers.recordIntent(db,body.teacherId,user.id);
      return send(res,201,{ok:true,phone});
    }
    if (action === 'demands') {
      const result = await demandMatchRepository.createCustomerDemand(mini.demandInput(user, body), user, body.requestKey);
      return send(res, 201, { ok: true, demandId: result.demand.id, ...result });
    }
    if (action === 'appointments') return send(res, 201, await mini.createAppointment(user, body));
    if (action === 'ayi-profile') return send(res, 200, await mini.saveProfile(user, body));
    if (action === 'applications') return send(res, 201, await mini.applyToJob(user, body));
  }
  if (action !== 'demands' && action !== 'demand-matches') return sendError(res, 404, '接口不存在');
  const id = Number(parts[3]);
  if (!Number.isSafeInteger(id) || id <= 0) throw new mini.MiniError('记录编号无效');
  const accessToken = readDemandAccessToken(req);
  if (!user && !accessToken) throw new mini.MiniError('请先登录', 401);
  if (user && user.role !== 'customer') throw new mini.MiniError('请使用客户账号', 403);
  if (action === 'demands' && req.method === 'GET') {
    if (parts.length === 5 && parts[4] === 'matches') {
      const matches = await demandMatchRepository.listPublicMatches(id, accessToken, user);
      return send(res, 200, { ok: true, demandId: id, matches });
    }
    if (parts.length === 4) {
      const demand = await demandMatchRepository.findCustomerDemand(id, accessToken, user);
      if (!demand) throw new mini.MiniError('无权查看这条需求', 403);
      return send(res, 200, { ok: true, demand });
    }
  }
  if (action === 'demand-matches' && parts.length === 5 && parts[4] === 'decision' && req.method === 'POST') {
    const body = await readBody(req);
    if (!body || !Number.isSafeInteger(Number(body.demandId))) throw new mini.MiniError('需求编号无效');
    const match = await demandMatchRepository.decideMatch(id, {
      demandId: Number(body.demandId), decision: body.decision, accessToken
    }, user);
    return send(res, 200, { ok: true, match });
  }
  sendError(res, 404, '接口不存在');
}

async function handleApi(req, res) {
  const parts = req.url.split('?')[0].split('/').filter(Boolean);
  const resource = parts[1];
  const id = parts[2] ? Number(parts[2]) : null;
  if (resource === 'team-preview') {
    if (!teamPreview.enabled()) return send(res,404,{});
    const key = getBearerToken(req);
    const action = parts[2];
    if (action==='issue' && req.method==='POST') {
      const code = teamPreview.issue(await getCurrentUser(req),key);
      return code ? send(res,200,{code}) : send(res,403,{});
    }
    if (action==='exchange' && req.method==='POST') {
      const grant = await teamPreview.access(key,true);
      return grant ? send(res,200,grant) : send(res,403,{});
    }
    if (req.method!=='GET' || !await teamPreview.access(key)) return send(res,403,{});
    if (action==='stores') return send(res,200,{stores:await teamPreview.catalog()});
    if (action==='photo' && parts.length===6 && parts.slice(3).every(x=>/^[1-9]\d{0,8}$/.test(x))) {
      const image = await teamPreview.photo(...parts.slice(3));
      if (image) return send(res,200,image.bytes,image.type);
    }
    return send(res,404,{});
  }
  if (resource==='ayi-photo' && req.method==='GET') {
    if (parts.length!==4 || !/^[1-9]\d{0,8}$/.test(parts[2]) || !/^[a-f0-9]{32}$/.test(parts[3])) return send(res,404,{});
    const photo = await backstageRepository.portrait(parts[2],parts[3],teamPreview.enabled());
    if (!photo) return send(res,404,{});
    const image = registrations.decodePhoto(photo);
    return send(res,200,image.bytes,image.type,{'X-Content-Type-Options':'nosniff'});
  }
  if (resource === 'registration-photo' && req.method === 'GET') {
    const ids = parts.slice(2);
    if (ids.length !== 3 || !ids.every(value => /^[1-9]\d{0,8}$/.test(value))) return send(res,404,{});
    const image = await registrations.photo(ids);
    return image ? send(res,200,image.bytes,image.type) : send(res,404,{});
  }
  const allowed = ['accounts', 'ayis', 'demands', 'appointments', 'applications', 'orders', 'stores', 'serviceModules', 'banners', 'orderDispatches', 'companyProfile'];
  if (resource === 'miniprogram' && req.method === 'GET' && parts.length === 2) {
    try {
      const acceptance = teamPreview.enabled();
      const catalog = expandMiniprogramImages(req, await backstageRepository.getMiniprogramData(acceptance));
      catalog.stores = await registrations.catalog(catalog.stores, getRequestOrigin(req), db, acceptance);
      catalog.companyProfile.customerServicePhone = await registrations.servicePhone(catalog.companyProfile.customerServicePhone);
      for (const store of catalog.stores) store.phone = catalog.companyProfile.customerServicePhone;
      const gzipAccepted = String(req.headers['accept-encoding'] || '').split(',').some((entry) => {
        const [encoding, quality] = entry.trim().toLowerCase().split(';');
        return encoding.trim() === 'gzip' && (!quality || !/^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(quality));
      });
      const headers = { Vary: 'Accept-Encoding' };
      if (gzipAccepted) {
        headers['Content-Encoding'] = 'gzip';
        send(res, 200, await gzipAsync(JSON.stringify(catalog)), undefined, headers);
      } else {
        send(res, 200, catalog, undefined, headers);
      }
    } catch (error) {
      send(res, 503, { ok: false, code: 'CATALOG_UNAVAILABLE', error: '服务暂时不可用，请稍后重试' });
    }
    return;
  }

  const currentUser = await getCurrentUser(req);

  if (resource === 'auth') {
    await handleAuth(req, res, parts, currentUser);
    return;
  }

  if (currentUser && currentUser.mustChangePassword && !isFirstPasswordChangeAllowed(resource, parts, req.method)) {
    send(res, 403, {
      ok: false,
      code: 'PASSWORD_CHANGE_REQUIRED',
      error: 'Password change required'
    });
    return;
  }

  if (resource === 'teachers') {
    try {
      if (!currentUser) return send(res,401,{error:'请登录'});
      if (req.method==='GET' && parts.length===2) {
        const data = await teachers.list(currentUser);
        return send(res,200,{...data,canPreview:data.boss && teamPreview.enabled()});
      }
      const create = req.method==='POST' && parts.length===2;
      if (!create && !(req.method==='PUT' && parts.length===3 && Number.isSafeInteger(id) && id>0)) {
        return send(res,405,{});
      }
      const body = await readBody(req,6*1024*1024);
      const result = await db.transaction(client=>teachers.save(client,currentUser,id,body));
      return send(res,create?201:200,result);
    } catch (error) {
      if (error.code==='23505') return send(res,409,{error:'手机号或员工账号已经关联老师'});
      return send(res,error.status||400,{error:error.safe ? error.message : '老师资料处理失败'});
    }
  }
  if (resource === 'registrations') {
    if (!Number.isSafeInteger(id)) return send(res,400,{});
    if (currentUser?.role !== 'boss') return send(res,currentUser ? 403 : 401,{});
    const body = ['PUT','POST'].includes(req.method) ? await readBody(req) : null;
    const [status,data] = await registrations.manage(currentUser,req.method,id,body);
    return send(res,status,data);
  }

  if (resource === 'operations') {
    if (!currentUser) return send(res,401,{error:'请先登录'});
    const ops = require('./repositories/operations');
    try {
      const daily = require('./repositories/operationsDaily');
      if (parts[2] === 'daily' && req.method === 'GET') {
        return send(res,200,await daily.daily(currentUser,Object.fromEntries(new URL(req.url,'http://localhost').searchParams)));
      }
      if (parts[2] === 'aftercare' && parts.length === 4 && ['GET','POST'].includes(req.method)) {
        const body=req.method==='POST'?await readBody(req,8192):undefined;
        if (req.method==='POST' && (!body || typeof body!=='object' || Array.isArray(body))) return sendError(res,400,'售后表单无效');
        return send(res,200,await daily.aftercare(currentUser,parts[3],body));
      }
      const risk = require('./repositories/operationsRisk');
      if (req.method === 'POST' && parts[2] === 'phone-check') {
        const body = await readBody(req, 2048);
        const target = body.resource;
        if (!['ayis','demands'].includes(target) || !accessControl.canAccessModule(currentUser,target).ok) {
          return send(res,403,{error:'无权查询该资料'});
        }
        return send(res,200,{exists:await resourceRepository.phoneExists(target,String(body.phone || ''))});
      }
      if (parts[2] === 'handoff' && req.method === 'POST') return send(res,200,await risk.handoff(currentUser,await readBody(req,8192)));
      if (parts[2] === 'adjustments') {
        if (req.method === 'GET' && parts.length === 4) return send(res,200,await risk.listAdjustments(currentUser,parts[3]));
        if (req.method === 'POST' && ['request','approve','reject'].includes(parts[3])) {
          return send(res,200,await risk.adjustment(currentUser,parts[3],await readBody(req,8192)));
        }
        return send(res,404,{error:'无此操作'});
      }
      if (req.method === 'GET' && parts.length === 2) return send(res,200,await ops.overview(currentUser));
      if (req.method === 'GET' && parts[2] === 'receipt') return send(res,200,await ops.receipt(currentUser,Number(parts[3])));
      if (req.method === 'POST') return send(res,200,await ops.change(currentUser,parts[2],await readBody(req,4500000)));
      return send(res,404,{error:'无此操作'});
    } catch (err) {
      if (err.safe) return send(res,err.status,{error:err.message});
      if (err.code==='23505') return send(res,409,{error:'合同号或收款请求重复，请刷新核对'});
      if (err.code==='42P01') return send(res,503,{error:'请先在后台数据库执行 V021 迁移'});
      return send(res,500,{error:'操作未完成，请刷新核对后再试'});
    }
  }

  if (resource === 'health' && parts[2] === 'database' && req.method === 'GET') {
    try {
      const result = await db.checkDatabase();
      send(res, 200, {
        ok: true,
        source: 'postgres',
        result
      });
    } catch (error) {
      send(res, 503, {
        ok: false,
        source: 'postgres',
        error: 'Database unavailable'
      });
    }
    return;
  }

  if (resource === 'notifications') {
    try {
      if (!currentUser) {
        send(res, 401, { ok: false, error: 'Login required' });
        return;
      }
      if (parts[2] === 'subscription-config' && req.method === 'GET') {
        send(res, 200, {
          ok: true,
          templates: notificationRepository.subscriptionConfig()
        });
        return;
      }
      if (parts[2] === 'unread-count' && req.method === 'GET') {
        send(res, 200, {
          ok: true,
          count: await notificationRepository.unreadCount(currentUser)
        });
        return;
      }
      if (parts[2] === 'read-all' && req.method === 'PUT') {
        await notificationRepository.markAllRead(currentUser);
        send(res, 200, { ok: true });
        return;
      }
      if (id && parts[3] === 'read' && req.method === 'PUT') {
        const notification = await notificationRepository.markRead(currentUser, id);
        if (!notification) {
          send(res, 404, { ok: false, error: 'Notification not found' });
          return;
        }
        send(res, 200, { ok: true, notification });
        return;
      }
      if (req.method === 'GET' && parts.length === 2) {
        const query = new URL(req.url, `http://${req.headers.host}`).searchParams;
        send(res, 200, Object.assign({ ok: true }, await notificationRepository.listForUser(currentUser, {
          unread: query.get('unread') || '',
          messageType: query.get('messageType') || '',
          keyword: query.get('keyword') || '',
          storeId: query.get('storeId') || '',
          startDate: query.get('startDate') || '',
          endDate: query.get('endDate') || '',
          page: query.get('page') || 1,
          pageSize: query.get('pageSize') || 20
        })));
        return;
      }
      send(res, 405, { ok: false, error: 'Method not allowed' });
    } catch (error) {
      sendError(res, error.status || 503, '消息暂时不可用');
    }
    return;
  }

  if (resource === 'service-categories' && req.method === 'GET') {
    try {
      send(res, 200, {
        source: 'postgres',
        data: await serviceCatalogRepository.listServiceCategories()
      });
    } catch (error) {
      send(res, 503, {
        source: 'postgres',
        error: 'Database unavailable'
      });
    }
    return;
  }

  if (resource === 'service-items' && req.method === 'GET') {
    try {
      send(res, 200, {
        source: 'postgres',
        data: await serviceCatalogRepository.listServiceItems()
      });
    } catch (error) {
      send(res, 503, {
        source: 'postgres',
        error: 'Database unavailable'
      });
    }
    return;
  }

  if (resource === 'service-catalog' && req.method === 'GET') {
    try {
      send(res, 200, {
        source: 'postgres',
        data: await serviceCatalogRepository.getServiceCatalog()
      });
    } catch (error) {
      send(res, 503, {
        source: 'postgres',
        error: 'Database unavailable'
      });
    }
    return;
  }

  if (resource === 'analytics' && req.method === 'GET') {
    if (!currentUser) {
      send(res, 401, { ok: false, error: 'Login required' });
      return;
    }
    try {
      const query = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`).searchParams;
      const view = parts[2] || 'overview';
      if (currentUser.role === 'store_staff' && view !== 'my') {
        return send(res,403,{error:'老师仅可查看本人业绩'});
      }
      if (view !== 'my' && !accessControl.canAccessModule(currentUser,'dashboard').ok)
        return send(res,403,{error:'没有经营报表权限'});
      const result = await backstageRepository.getAnalytics(currentUser, Object.fromEntries(query.entries()), view);
      send(res, 200, Object.assign({ ok: true, view }, result));
    } catch (error) {
      sendError(res, error.status || 400, 'Analytics failed', error.message);
    }
    return;
  }

  if (resource === 'dashboard' && req.method === 'GET') {
    const authz = accessControl.canAccessResource(currentUser, resource, req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    if (accessControl.dataScope(currentUser).type !== 'all') {
      return send(res,403,{error:'请查看授权范围内的工作台业绩'});
    }
    try {
      const query = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`).searchParams;
      send(res, 200, await backstageRepository.getDashboard(Object.fromEntries(query.entries())));
    } catch (error) {
      sendError(res, 503, 'Database unavailable', error.message);
    }
    return;
  }

  if (resource === 'auditLogs' && req.method === 'GET') {
    const authz = accessControl.canAccessResource(currentUser, resource, req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: '您没有访问审计日志的权限' });
      return;
    }
    try {
      const query = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`).searchParams;
      const filters = auditQueryFromSearchParams(query);
      if (parts[2] === 'export') {
        const rows = await backstageRepository.listAuditLogsForExport(Object.assign({}, filters, { limit: 10000 }));
        await backstageRepository.writeAuditExport(getActor(req, currentUser), filters, rows.length);
        sendCsv(res, `操作记录_${timestampForFilename()}.csv`, auditLogsToCsv(rows));
        return;
      }
      send(res, 200, await backstageRepository.listAuditLogs(filters));
    } catch (error) {
      sendError(res, 503, 'Database unavailable', error.message);
    }
    return;
  }

  if (resource === 'exportInfo' && req.method === 'GET') {
    const authz = accessControl.canAccessResource(currentUser, 'exportInfo', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: '您没有导出信息的权限' });
      return;
    }
    try {
      const query = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`).searchParams;
      const filters = exportInfoQueryFromSearchParams(query);
      const typeConfig = exportInfoTypes[filters.type];
      if (!typeConfig) {
        send(res, 400, { ok: false, error: '请选择导出对象' });
        return;
      }
      const targetAuthz = accessControl.canAccessResource(currentUser, typeConfig.resource, 'GET');
      if (!targetAuthz.ok) {
        send(res, targetAuthz.status, { ok: false, error: targetAuthz.message || '您没有该导出权限' });
        return;
      }
      const accessFilter = accessControl.listFilterForUser(currentUser, typeConfig.resource);
      const records = accessFilter
        ? await resourceRepository.listWhere(typeConfig.resource, accessFilter)
        : await resourceRepository.list(typeConfig.resource);
      const filtered = records.filter((record) => recordMatchesExportFilters(record, filters));
      if (parts[2] === 'export') {
        const limited = filtered.slice(0, 10000);
        const filename = `${typeConfig.filename}_${filters.status || filters.interviewMethod || exportInfoDateLabel(filters)}.csv`;
        sendCsv(res, filename, exportInfoRowsToCsv(filters.type, limited));
        return;
      }
      const page = Math.max(Number(filters.page) || 1, 1);
      const pageSize = Math.min(Math.max(Number(filters.pageSize) || 20, 1), 100);
      const start = (page - 1) * pageSize;
      send(res, 200, {
        ok: true,
        type: filters.type,
        label: typeConfig.label,
        total: filtered.length,
        page,
        pageSize,
        items: filtered.slice(start, start + pageSize)
      });
    } catch (error) {
      sendError(res, 503, '导出信息查询失败', error.message);
    }
    return;
  }

  if (resource === 'todos' && req.method === 'GET') {
    const authz = accessControl.canAccessResource(currentUser, 'todos', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      const query = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`).searchParams;
      send(res, 200, await demandFollowUpRepository.listTodos(currentUser, {
        category: query.get('category'),
        keyword: query.get('keyword'),
        operatorId: query.get('operatorId'),
        page: query.get('page'),
        pageSize: query.get('pageSize')
      }));
    } catch (error) {
      sendError(res, error.status || 400, 'Load todos failed', error.message);
    }
    return;
  }

  if (resource === 'company-profile') {
    const authz = accessControl.canAccessResource(currentUser, 'companyProfile', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      if (req.method === 'GET') {
        send(res, 200, await companyProfileRepository.getProfile());
        return;
      }
      if (req.method === 'PUT') {
        const body = await readBody(req);
        if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res,400,{error:'公司配置格式错误'});
        const previous = await companyProfileRepository.getProfile();
        for (const field of Object.keys(companyProfileRepository.publicProfile(previous))) {
          if (body[field] == null) body[field] = previous[field];
          if (typeof body[field] !== 'string') return send(res,400,{error:'公司配置字段应为文本'});
        }
        if (body.companyLogo && body.companyLogo !== previous.companyLogo) {
          try {
            teachers.validatePhoto(body.companyLogo);
            if (Buffer.byteLength(body.companyLogo.split(',')[1],'base64')>256*1024) throw Error();
          } catch {
            return send(res,400,{error:'公司 Logo 仅支持 256 KB 以内的 JPEG 或 PNG'});
          }
        }
        if (body.customerServicePhone && body.customerServicePhone !== previous.customerServicePhone &&
            !await registrations.servicePhone(body.customerServicePhone)) {
          return send(res,400,{error:'请填写有效的总部客服电话，不可使用员工私人号码'});
        }
        send(res, 200, await companyProfileRepository.updateProfile(body, getActor(req, currentUser)));
        return;
      }
      send(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      sendError(res, error.status || 400, 'Company profile failed', error.message);
    }
    return;
  }

  if (resource === 'miniprogram') {
    try {
      await handleMiniBusiness(req, res, parts, currentUser);
    } catch (error) {
      if (error instanceof mini.MiniError || error.safe === true) {
        sendError(res, error.status, error.message);
      } else if (error.code === '23505') {
        sendError(res, 409, '记录已存在，请联系顾问核对');
      } else if (error instanceof SyntaxError || error.status === 400) {
        sendError(res, 400, '请检查提交的信息');
      } else if ([403, 404, 409].includes(error.status)) {
        sendError(res, error.status, error.status === 409 ? '该记录已处理' : '无法访问这条记录');
      } else {
        sendError(res, 503, '服务暂时不可用，请稍后重试');
      }
    }
    return;
  }

  if (resource === 'ayis' && parts[2] === 'candidates' && req.method === 'GET') {
    const authz = accessControl.canAccessResource(currentUser, 'ayis', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      const query = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`).searchParams;
      send(res, 200, Object.assign({ ok: true }, await ayiAvailabilityRepository.listCandidates(Object.fromEntries(query.entries()), currentUser)));
    } catch (error) {
      sendError(res, error.status || 400, 'Load ayi candidates failed', error.message);
    }
    return;
  }

  if (resource === 'ayis' && id && parts[3] === 'availability') {
    const authz = accessControl.canAccessResource(currentUser, 'ayis', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      await requireScopedRecord(currentUser, 'ayis', id, req.method !== 'GET');
      if (req.method === 'GET') {
        send(res, 200, { ok: true, profile: await ayiAvailabilityRepository.getProfile(id) });
        return;
      }
      if (req.method === 'PUT' || req.method === 'POST') {
        const body = await readBody(req);
        send(res, 200, { ok: true, profile: await ayiAvailabilityRepository.updateAvailability(id, body, getActor(req, currentUser)) });
        return;
      }
      send(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      sendError(res, error.status || 400, 'Ayi availability failed', error.message);
    }
    return;
  }

  if (resource === 'ayis' && id && parts[3] === 'preferences') {
    const authz = accessControl.canAccessResource(currentUser, 'ayis', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      await requireScopedRecord(currentUser, 'ayis', id, true);
      if (req.method !== 'PUT' && req.method !== 'POST') {
        send(res, 405, { error: 'Method not allowed' });
        return;
      }
      const body = await readBody(req);
      send(res, 200, { ok: true, profile: await ayiAvailabilityRepository.updatePreferences(id, body, getActor(req, currentUser)) });
    } catch (error) {
      sendError(res, error.status || 400, 'Ayi preferences failed', error.message);
    }
    return;
  }

  // Check the profile and every related demand independently. Return no contact fields.
  if (resource === 'ayis' && id && parts[3] === 'recommendations' && req.method === 'GET') {
    if (!['ayis','demands'].every(key => accessControl.canAccessResource(currentUser,key,'GET').ok)) {
      return sendError(res,403,'无权查看关联推荐');
    }
    try {
      await requireScopedRecord(currentUser,'ayis',id);
      const filter = accessControl.listFilterForUser(currentUser,'demands');
      const params = [...(filter?.params || []),Number(id)];
      const where = filter ? ' WHERE '+filter.clause : '';
      const result = await db.query(
        'SELECT dm.demand_id AS "demandId", dm.status, dm.created_at AS "createdAt" '+
        'FROM demand_matches dm JOIN (SELECT id FROM demands'+where+') d ON d.id=dm.demand_id '+
        'WHERE dm.ayi_id=$'+params.length+' ORDER BY dm.created_at DESC,dm.id DESC',params);
      return send(res,200,{matches:result.rows});
    } catch (error) {
      return sendError(res,error.status||500,'无法读取推荐历史');
    }
  }

  if (resource === 'ayis' && id && parts[3] === 'status-history' && req.method === 'GET') {
    const authz = accessControl.canAccessResource(currentUser, 'ayis', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      await requireScopedRecord(currentUser, 'ayis', id);
      const history = await ayiAvailabilityRepository.listHistory(id, currentUser);
      const {rows} = await db.query(
        `SELECT occurred_at AS "createdAt", actor_name_snapshot AS "changedByName",
          '业务状态' AS "changeType", after_data AS "afterData", before_data AS "beforeData"
         FROM audit_logs WHERE entity_type='ayiBusinessStatus' AND resource_id_text=$1
         ORDER BY id DESC LIMIT 100`, [String(id)]);
      send(res, 200, { ok: true, history: [...history,...rows].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)) });
    } catch (error) {
      sendError(res, error.status || 400, 'Load ayi history failed', error.message);
    }
    return;
  }

  if (resource === 'ayis' && id && parts[3] === 'recommendation-check' && req.method === 'GET') {
    const authz = accessControl.canAccessResource(currentUser, 'ayis', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      const query = new URL(req.url, `http://${req.headers.host || `localhost:${PORT}`}`).searchParams;
      send(res, 200, { ok: true, recommendation: await ayiAvailabilityRepository.checkRecommendable(id, Object.fromEntries(query.entries())) });
    } catch (error) {
      sendError(res, error.status || 400, 'Check ayi recommendation failed', error.message);
    }
    return;
  }

  if (resource === 'demands' && parts[2] === 'assignable-operators' && req.method === 'GET') {
    const authz = accessControl.canAccessResource(currentUser, 'demands', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      send(res, 200, {
        ok: true,
        operators: await demandFollowUpRepository.listAssignableOperators(currentUser)
      });
    } catch (error) {
      sendError(res, error.status || 400, 'Load assignable operators failed', error.message);
    }
    return;
  }

  if (resource === 'demands' && id && parts[3] === 'assignment') {
    const authz = accessControl.canAccessResource(currentUser, 'demands', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      if (req.method !== 'PUT' && req.method !== 'POST') {
        send(res, 405, { error: 'Method not allowed' });
        return;
      }
      const body = await readBody(req);
      send(res, 200, {
        ok: true,
        demand: await demandFollowUpRepository.assignDemand(id, body, currentUser)
      });
    } catch (error) {
      sendError(res, error.status || 400, 'Assign demand failed', error.message);
    }
    return;
  }

  if (resource === 'demands' && id && parts[3] === 'follow-ups') {
    const authz = accessControl.canAccessResource(currentUser, 'demands', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      if (req.method === 'GET') {
        send(res, 200, Object.assign({ ok: true }, await demandFollowUpRepository.listFollowUps(id, currentUser)));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        send(res, 201, Object.assign({ ok: true }, await demandFollowUpRepository.createFollowUp(id, body, currentUser)));
        return;
      }
      send(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      sendError(res, error.status || 400, 'Follow-up failed', error.message);
    }
    return;
  }

  if (resource === 'demands' && id && parts[3] === 'matches') {
    try {
      requireBackstageResource(currentUser, 'demands', req.method);
      if (req.method === 'GET') {
        send(res, 200, {
          ok: true,
          demandId: id,
          matches: await demandMatchRepository.listBackstageMatches(id, currentUser)
        });
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        const match = await demandMatchRepository.createBackstageMatch(id, body, getActor(req, currentUser), currentUser);
        send(res, 201, { ok: true, match });
        return;
      }
      send(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      sendApiError(res, error, 'Demand matching failed');
    }
    return;
  }

  if (resource === 'appointments' && id && parts[3] === 'status' && req.method === 'PUT') {
    const authz = accessControl.canAccessResource(currentUser, 'appointments', req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      const allowedStatuses = ['待安排', '待面试', '面试中', '已面试', '跟进中', '已完成', '已取消'];
      const body = await readBody(req);
      if (!allowedStatuses.includes(body.status)) {
        send(res, 400, { ok: false, error: 'Invalid interview status' });
        return;
      }
      const before = await resourceRepository.findById('appointments', id);
      if (!before) {
        send(res, 404, { ok: false, error: 'Record not found' });
        return;
      }
      if (!accessControl.canAccessRecord(currentUser, 'appointments', before)) {
        send(res, 403, { ok: false, error: 'Permission denied' });
        return;
      }
      const record = await resourceRepository.update('appointments', id, {
        status: body.status,
        statusUpdatedBy: currentUser && currentUser.id ? Number(currentUser.id) : null,
        statusUpdatedAt: new Date().toISOString()
      }, getActor(req, currentUser));
      await emitResourceNotifications('appointments', record, before);
      send(res, 200, expandResourceImages(req, 'appointments', record));
    } catch (error) {
      sendError(res, error.status || 400, 'Update interview status failed', error.message);
    }
    return;
  }

  if (resource === 'demandMatches' && id && parts[3] === 'expire' && req.method === 'POST') {
    try {
      requireBackstageResource(currentUser, 'demands', req.method);
      const match = await demandMatchRepository.expireBackstageMatch(id, getActor(req, currentUser), currentUser);
      send(res, 200, { ok: true, match });
    } catch (error) {
      sendApiError(res, error, 'Expire match failed');
    }
    return;
  }

  if (resource === 'orderDispatches') {
    const authz = accessControl.canAccessResource(currentUser, resource, req.method);
    if (!authz.ok) {
      send(res, authz.status, { ok: false, error: authz.message });
      return;
    }
    try {
      if (req.method === 'GET') {
        send(res, 200, await backstageRepository.listDispatches(accessControl.listFilterForUser(currentUser, resource)));
        return;
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        if (accessControl.dataScope(currentUser).type !== 'all') {
          return sendError(res, 403, '该派单入口仅支持全局权限账号');
        }
        const payload = accessControl.scopePayloadForCreate(currentUser, resource, body);
        send(res, 201, await backstageRepository.createDispatch(payload, getActor(req, currentUser)));
        return;
      }
      if (req.method === 'PUT' && id) {
        const body = await readBody(req);
        const before = await resourceRepository.findById(resource, id);
        if (!before) {
          send(res, 404, { error: 'Record not found' });
          return;
        }
        if (!accessControl.canAccessRecord(currentUser, resource, before)) {
          send(res, 403, { ok: false, error: 'Permission denied' });
          return;
        }
        const payload = accessControl.scopePayloadForUpdate(currentUser, resource, body, before);
        const record = await resourceRepository.update(resource, id, payload, getActor(req, currentUser));
        if (!record) {
          send(res, 404, { error: 'Record not found' });
          return;
        }
        send(res, 200, record);
        return;
      }
      if (req.method === 'DELETE' && id) {
        const before = await resourceRepository.findById(resource, id);
        if (!before) {
          send(res, 404, { error: 'Record not found' });
          return;
        }
        if (!accessControl.canAccessRecord(currentUser, resource, before)) {
          send(res, 403, { ok: false, error: 'Permission denied' });
          return;
        }
        const deleted = await resourceRepository.remove(resource, id, getActor(req, currentUser));
        if (!deleted) {
          send(res, 404, { error: 'Record not found' });
          return;
        }
        send(res, 200, { ok: true });
        return;
      }
      send(res, 405, { error: 'Method not allowed' });
    } catch (error) {
      sendError(res, error.status || 400, error.safe ? error.message : 'Order dispatch failed');
    }
    return;
  }

  if (resource === 'accounts' && req.method !== 'GET') {
    if (!requireAccountsAccess(res, currentUser)) return;
    if (currentUser?.role === 'store_manager') return sendError(res, 403, '请通过员工账号管理提交审批');
    if (id) {
      const { rowCount } = await db.query(
        `SELECT 1 FROM user_accounts u WHERE u.related_profile_type='backstage_accounts' AND u.related_profile_id=$1
         AND COALESCE((SELECT ap.state FROM staff_account_approvals ap WHERE ap.account_id=u.id ORDER BY ap.id DESC LIMIT 1),'approved')<>'approved'`,
        [String(id)]);
      if (rowCount) return sendError(res, 403, '请通过员工账号管理完成审批');
    }
  }
  if (!allowed.includes(resource)) {
    send(res, 404, { error: 'Unknown resource' });
    return;
  }

  const authz = accessControl.canAccessResource(currentUser, resource, req.method);
  if (!authz.ok) {
    send(res, authz.status, { ok: false, error: authz.message });
    return;
  }

  if (req.method === 'GET') {
    try {
      if (id) {
        const record = await resourceRepository.findById(resource, id);
        if (!record) {
          send(res, 404, { error: 'Record not found' });
          return;
        }
        const serviceModuleType = resource === 'serviceModules' ? getServiceModuleTypeFromQuery(req) : '';
        if (serviceModuleType === '__invalid__') {
          send(res, 400, { ok: false, error: 'Invalid moduleType' });
          return;
        }
        if (resource === 'serviceModules' && serviceModuleType && record.moduleType !== serviceModuleType) {
          send(res, 403, { ok: false, error: 'Cannot load service module across type pages' });
          return;
        }
        if (!accessControl.canAccessRecord(currentUser, resource, record)) {
          send(res, 403, { ok: false, error: 'Permission denied' });
          return;
        }
        send(res, 200, expandResourceImages(req, resource, record));
        return;
      }
      const serviceModuleType = resource === 'serviceModules' ? getServiceModuleTypeFromQuery(req) : '';
      if (serviceModuleType === '__invalid__') {
        send(res, 400, { ok: false, error: 'Invalid moduleType' });
        return;
      }
      const accessFilter = accessControl.listFilterForUser(currentUser, resource);
      const filters = [];
      const params = [];
      if (accessFilter) {
        filters.push(accessFilter.clause);
        params.push(...(accessFilter.params || []));
      }
      if (serviceModuleType) {
        params.push(serviceModuleType);
        filters.push(`module_type = $${params.length}`);
      }
      const filter = filters.length ? { clause: filters.join(' AND '), params } : null;
      const records = filter ? await resourceRepository.listWhere(resource, filter) : await resourceRepository.list(resource);
      send(res, 200, expandResourceImages(req, resource, records));
    } catch (error) {
      sendError(res, 503, 'Database unavailable', error.message);
    }
    return;
  }

  if (req.method === 'POST') {
    try {
      const body = await readBody(req);
      const serviceModuleType = resource === 'serviceModules' ? getServiceModuleTypeFromQuery(req) : '';
      if (serviceModuleType === '__invalid__') {
        send(res, 400, { ok: false, error: 'Invalid moduleType' });
        return;
      }
      const payload = accessControl.scopePayloadForCreate(currentUser, resource, body);
      if (resource === 'appointments' && payload.demandId) {
        await requireScopedRecord(currentUser, 'demands', payload.demandId);
      }
      if (resource === 'serviceModules') {
        if (!serviceModuleType) {
          send(res, 400, { ok: false, error: 'moduleType query is required' });
          return;
        }
        payload.moduleType = serviceModuleType;
      }
      const preparedPayload = resource === 'stores'
        ? prepareStoreImagePayload(req, payload)
        : resource === 'serviceModules'
          ? prepareServiceModuleImagePayload(req, payload)
          : payload;
      const record = await resourceRepository.create(resource, preparedPayload, getActor(req, currentUser));
      await emitResourceNotifications(resource, record, null);
      send(res, 201, expandResourceImages(req, resource, record));
    } catch (error) {
      sendError(res, error.status || 400, error.safe ? error.message : 'Create failed');
    }
    return;
  }

  if (req.method === 'PUT' && id) {
    try {
      const body = await readBody(req);
      const before = await resourceRepository.findById(resource, id);
      if (!before) {
        send(res, 404, { error: 'Record not found' });
        return;
      }
      if (!accessControl.canAccessRecord(currentUser, resource, before)) {
        send(res, 403, { ok: false, error: 'Permission denied' });
        return;
      }
      const serviceModuleType = resource === 'serviceModules' ? getServiceModuleTypeFromQuery(req) : '';
      if (serviceModuleType === '__invalid__') {
        send(res, 400, { ok: false, error: 'Invalid moduleType' });
        return;
      }
      if (resource === 'serviceModules' && serviceModuleType && before.moduleType !== serviceModuleType) {
        send(res, 403, { ok: false, error: 'Cannot edit service module across type pages' });
        return;
      }
      const payload = accessControl.scopePayloadForUpdate(currentUser, resource, body, before);
      if (resource === 'appointments' && payload.demandId && Number(payload.demandId) !== Number(before.demandId)) {
        await requireScopedRecord(currentUser, 'demands', payload.demandId);
      }
      if (resource === 'ayis' && currentUser.role === 'store_staff') {
        await requireScopedRecord(currentUser, resource, id, true);
        delete payload.currentOwnerAccountId;
      }
      if (resource === 'serviceModules') {
        payload.moduleType = before.moduleType;
      }
      const preparedPayload = resource === 'stores'
        ? prepareStoreImagePayload(req, payload, id)
        : resource === 'serviceModules'
          ? prepareServiceModuleImagePayload(req, payload, id)
          : payload;
      const record = await resourceRepository.update(resource, id, preparedPayload, getActor(req, currentUser));
      if (!record) {
        send(res, 404, { error: 'Record not found' });
        return;
      }
      await emitResourceNotifications(resource, record, before);
      send(res, 200, expandResourceImages(req, resource, record));
    } catch (error) {
      sendError(res, error.status || 400, error.safe ? error.message : 'Update failed');
    }
    return;
  }

  if (req.method === 'DELETE' && id) {
    try {
      const before = await resourceRepository.findById(resource, id);
      if (!before) {
        send(res, 404, { error: 'Record not found' });
        return;
      }
      if (!accessControl.canAccessRecord(currentUser, resource, before)) {
        send(res, 403, { ok: false, error: 'Permission denied' });
        return;
      }
      const serviceModuleType = resource === 'serviceModules' ? getServiceModuleTypeFromQuery(req) : '';
      if (serviceModuleType === '__invalid__') {
        send(res, 400, { ok: false, error: 'Invalid moduleType' });
        return;
      }
      if (resource === 'serviceModules' && serviceModuleType && before.moduleType !== serviceModuleType) {
        send(res, 403, { ok: false, error: 'Cannot delete service module across type pages' });
        return;
      }
      if (resource === 'ayis') await requireScopedRecord(currentUser, resource, id, true);
      const deleted = await resourceRepository.remove(resource, id, getActor(req, currentUser));
      if (!deleted) {
        send(res, 404, { error: 'Record not found' });
        return;
      }
      send(res, 200, { ok: true });
    } catch (error) {
      sendError(res, error.status || 400, error.safe ? error.message : 'Delete failed');
    }
    return;
  }

  send(res, 405, { error: 'Method not allowed' });
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.method === 'OPTIONS') {
      send(res, 204, '');
      return;
    }
    if (req.url.startsWith('/api/')) {
      await handleApi(req, res);
      return;
    }
    serveStatic(req, res);
  } catch (error) {
    send(res, 500, { ok: false, error: '服务暂时不可用，请稍后重试' });
  }
});

if (require.main === module) {
  server.listen(PORT, HOST, () => {
    console.log(`北京阳光北亚家政后台已启动 ${HOST}:${PORT}`);
    notificationRepository.startScheduler();
    notificationRepository.startFollowUpReminderScheduler();
  });
}
module.exports = server;

async function shutdown() {
  await db.closePool();
  server.close(() => process.exit(0));
}

function sendError(res, status, message) {
  send(res, status, {
    ok: false,
    error: message
  });
}

function getActor(req, user) {
  if (user) {
    return {
      id: user.id,
      name: user.username || user.phone || `user:${user.id}`,
      role: user.role,
      storeId: user.storeId || (user.store && user.store.id) || null,
      organizationType: user.organizationType || ''
    };
  }
  const decodeHeader = (value, fallback) => {
    if (!value) return fallback;
    try {
      return decodeURIComponent(value);
    } catch (error) {
      return value;
    }
  };
  return {
    name: decodeHeader(req.headers['x-actor-name'], '后台'),
    role: decodeHeader(req.headers['x-actor-role'], 'system')
  };
}

if (require.main === module) {
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
