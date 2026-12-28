const db = require('../db');

const CREATE_ACTION_TYPES = {
  ayis: 'create_ayi',
  demands: 'create_demand',
  appointments: 'create_appointment',
  demand_follow_ups: 'create_follow_up'
};

const UPDATE_ACTION_TYPES = {
  ayis: 'review_ayi',
  demands: 'update_business_status',
  appointments: 'update_business_status',
  orderDispatches: 'update_business_status',
  orders: 'update_business_status'
};

const BACKSTAGE_ACCOUNT_ROLES = new Set(['operator', 'boss', 'management', 'store_manager', 'store_staff']);
const BACKSTAGE_ACCOUNT_PERMISSIONS = new Set([
  '阿姨管理',
  '客户需求',
  '今日待办',
  '预约面试',
  '接单申请',
  '订单跟进',
  '人工派单',
  '门店信息',
  '服务中心',
  '首页轮播',
  'ayis',
  'demands',
  'todos',
  'appointments',
  'applications',
  'orders',
  'orderDispatches',
  'stores',
  'serviceModules',
  'banners'
]);

const resourceConfigs = {
  accounts: {
    table: 'backstage_accounts',
    required: ['name', 'role'],
    columns: {
      name: 'name',
      phone: 'phone',
      role: 'role',
      storeId: 'store_id',
      organizationType: 'organization_type',
      entry: 'entry',
      permissions: 'permissions',
      status: 'status',
      accountStatus: 'account_status',
      note: 'note'
    },
    defaults: { entry: '后台管理', permissions: [], status: '启用' },
    orderBy: 'id ASC'
  },
  ayis: {
    table: 'ayis',
    required: ['name', 'phone'],
    columns: {
      image: 'image',
      imageAuthorized: 'image_authorized',
      workHistory: 'work_history',
      skillVerified: 'skill_verified',
      name: 'name',
      phone: 'phone',
      source: 'source',
      age: 'age',
      hometown: 'hometown',
      serviceType: 'service_type',
      experience: 'experience',
      liveType: 'live_type',
      salary: 'salary',
      availableTime: 'available_time',
      skills: 'skills',
      storeId: 'store_id',
      featured: 'featured',
      featuredTitle: 'featured_title',
      businessStatus: 'business_status',
      status: 'status',
      idCardImage: 'id_card_image',
      healthCertImage: 'health_cert_image',
      skillCertImage: 'skill_cert_image',
      intro: 'intro',
      visible: 'visible',
      serviceStatus: 'service_status',
      availableFrom: 'available_from',
      availableTo: 'available_to',
      statusConfirmedAt: 'status_confirmed_at',
      createdByAccountId: 'created_by_account_id',
      sourceStoreId: 'source_store_id',
      updatedByAccountId: 'updated_by_account_id',
      currentOwnerAccountId: 'current_owner_account_id',
      currentStoreId: 'current_store_id',
      scheduleNeedsConfirmation: 'schedule_needs_confirmation',
      preferenceRegions: 'preference_regions',
      preferenceServices: 'preference_services',
      minSalary: 'min_salary',
      maxSalary: 'max_salary',
      recommendable: 'recommendable'
    },
    defaults: { source: '后台录入', skills: [], status: '待审核', visible: true, featured: false },
    orderBy: 'ayis.updated_at DESC, ayis.id DESC'
  },
  demands: {
    table: 'demands',
    required: ['customerName', 'phone'],
    columns: {
      customerName: 'customer_name',
      phone: 'phone',
      source: 'source',
      serviceType: 'service_type',
      city: 'city',
      address: 'address',
      startTime: 'start_time',
      budget: 'budget',
      familyInfo: 'family_info',
      consultant: 'consultant',
      followNote: 'follow_note',
      lostReason: 'lost_reason',
      status: 'status',
      assignedOperatorId: 'assigned_operator_id',
      assignedAt: 'assigned_at',
      assignedBy: 'assigned_by',
      lastFollowedUpAt: 'last_followed_up_at',
      nextFollowUpAt: 'next_follow_up_at',
      createdByAccountId: 'created_by_account_id',
      sourceStoreId: 'source_store_id',
      updatedByAccountId: 'updated_by_account_id',
      currentOwnerAccountId: 'current_owner_account_id',
      currentStoreId: 'current_store_id'
    },
    defaults: { source: '后台录入', status: '待处理' },
    orderBy: 'updated_at DESC, id DESC'
  },
  appointments: {
    table: 'appointments',
    required: ['customerName'],
    columns: {
      demandId: 'demand_id',
      ayiId: 'ayi_id',
      customerName: 'customer_name',
      phone: 'phone',
      ayiName: 'ayi_name',
      serviceType: 'service_type',
      date: 'date',
      address: 'address',
      interviewMethod: 'interview_method',
      interviewResult: 'interview_result',
      nextStep: 'next_step',
      consultant: 'consultant',
      status: 'status',
      statusUpdatedBy: 'status_updated_by',
      statusUpdatedAt: 'status_updated_at',
      createdByAccountId: 'created_by_account_id',
      sourceStoreId: 'source_store_id',
      updatedByAccountId: 'updated_by_account_id',
      currentOwnerAccountId: 'current_owner_account_id',
      currentStoreId: 'current_store_id',
      note: 'note'
    },
    defaults: { status: '待安排' },
    orderBy: 'updated_at DESC, id DESC'
  },
  applications: {
    table: 'applications',
    required: ['ayiName'],
    columns: {
      ayiName: 'ayi_name',
      ayiPhone: 'ayi_phone',
      demandId: 'demand_id',
      serviceType: 'service_type',
      customerAddress: 'customer_address',
      startTime: 'start_time',
      budget: 'budget',
      consultant: 'consultant',
      status: 'status',
      note: 'note'
    },
    defaults: { status: '已申请' },
    orderBy: 'updated_at DESC, id DESC'
  },
  orders: {
    table: 'orders',
    required: ['orderNo', 'customerName'],
    columns: {
      orderNo: 'order_no',
      customerName: 'customer_name',
      customerPhone: 'customer_phone',
      ayiName: 'ayi_name',
      ayiPhone: 'ayi_phone',
      serviceType: 'service_type',
      address: 'address',
      startTime: 'start_time',
      price: 'price',
      consultant: 'consultant',
      contractStatus: 'contract_status',
      payStatus: 'pay_status',
      status: 'status',
      note: 'note'
    },
    defaults: { status: '待上户' },
    orderBy: 'updated_at DESC, id DESC'
  },
  stores: {
    table: 'stores',
    required: ['name'],
    columns: {
      image: 'image',
      name: 'name',
      district: 'district',
      address: 'address',
      phone: 'phone',
      area: 'area',
      tags: 'tags',
      canStay: 'can_stay',
      visible: 'visible',
      intro: 'intro',
      businessHours: 'business_hours',
      managerName: 'manager_name',
      managerTitle: 'manager_title',
      managerImage: 'manager_image',
      managerIntro: 'manager_intro',
      staffCount: 'staff_count',
      consultantCount: 'consultant_count',
      ayiCount: 'ayi_count',
      teamIntro: 'team_intro',
      latitude: 'latitude',
      longitude: 'longitude'
    },
    defaults: { tags: [], canStay: false, visible: true },
    orderBy: 'id ASC'
  },
  serviceModules: {
    table: 'service_modules',
    required: ['title'],
    columns: {
      title: 'title',
      summary: 'summary',
      image: 'image',
      moduleType: 'module_type',
      iconText: 'icon_text',
      iconImage: 'icon_image',
      theme: 'theme',
      targetType: 'target_type',
      targetValue: 'target_value',
      sort: 'sort',
      visible: 'visible'
    },
    defaults: { moduleType: 'highlight', sort: 0, visible: true },
    orderBy: 'sort ASC, id ASC'
  },
  banners: {
    table: 'banners',
    required: ['title'],
    columns: {
      title: 'title',
      subtitle: 'subtitle',
      image: 'image',
      targetType: 'target_type',
      sort: 'sort',
      visible: 'visible'
    },
    defaults: { sort: 0, visible: true },
    orderBy: 'sort ASC, id ASC'
  },
  orderDispatches: {
    table: 'order_dispatches',
    required: ['ayiName'],
    columns: {
      orderId: 'order_id',
      orderNo: 'order_no',
      ayiName: 'ayi_name',
      ayiPhone: 'ayi_phone',
      dispatchType: 'dispatch_type',
      status: 'status',
      assignedBy: 'assigned_by',
      note: 'note'
    },
    defaults: { dispatchType: '人工派单', status: '已派单' },
    orderBy: 'updated_at DESC, id DESC'
  }
};

function getConfig(resource) {
  const config = resourceConfigs[resource];
  if (!config) throw new Error(`Unknown resource: ${resource}`);
  return config;
}

function toArray(value) {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (value === undefined || value === null || value === '') return [];
  return String(value).split(',').map((item) => item.trim()).filter(Boolean);
}

function toBoolean(value) {
  return value === true || value === 'true' || value === 1 || value === '1';
}

function toNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeValue(key, value) {
  if (['businessStatus','lostReason'].includes(key)) return value === '' || value === undefined ? null : value;
  if (['permissions', 'skills', 'tags'].includes(key)) return toArray(value);
  if (['visible', 'canStay', 'featured'].includes(key)) return toBoolean(value);
  if ([
    'age',
    'experience',
    'sort',
    'demandId',
    'ayiId',
    'orderId',
    'storeId',
    'staffCount',
    'consultantCount',
    'ayiCount',
    'latitude',
    'longitude',
    'assignedOperatorId',
    'statusUpdatedBy',
    'createdByAccountId',
    'updatedByAccountId',
    'currentOwnerAccountId',
    'currentStoreId',
    'sourceStoreId'
  ].includes(key)) return toNumber(value);
  return value === undefined ? null : value;
}

function validateStorePoint(payload, before={}) {
  const {latitude, longitude} = payload;
  const moved = payload.address !== undefined && String(payload.address ?? '').trim() !== String(before.address ?? '').trim();
  const omitted = latitude === undefined && longitude === undefined;
  if (moved && (omitted || (Number(latitude)===Number(before.latitude) && Number(longitude)===Number(before.longitude)))) {
    payload.latitude = payload.longitude = null;
    return;
  }
  if (omitted) return;
  const blank = v => v === null || v === '';
  if (blank(latitude) && blank(longitude)) return;
  const valid = (v,max) => ['string','number'].includes(typeof v) && /^-?\d+(?:\.\d{1,6})?$/.test(String(v))
    && Number(v)!==0 && Math.abs(Number(v))<=max;
  if (!valid(latitude,90) || !valid(longitude,180)) {
    throw Object.assign(new Error('请同时填写有效的 GCJ-02 经纬度，最多六位小数，或同时留空'),{status:400,safe:true});
  }
}

function normalizePayload(config, payload, partial = false) {
  const source = Object.assign({}, partial ? {} : config.defaults, payload || {});
  const normalized = {};

  Object.entries(config.columns).forEach(([apiKey, column]) => {
    if (source[apiKey] !== undefined) {
      normalized[column] = normalizeValue(apiKey, source[apiKey]);
    }
  });

  if (!partial) {
    config.required.forEach((key) => {
      const column = config.columns[key];
      if (!normalized[column]) {
        throw new Error(`${key} is required`);
      }
    });
  }

  if (config.table === 'backstage_accounts') {
    if (normalized.role !== undefined && !BACKSTAGE_ACCOUNT_ROLES.has(normalized.role)) {
      throw new Error('后台账号角色只能是运营端或管理端');
    }
    if (normalized.role === '运营端' && normalized.permissions !== undefined) {
      const invalidPermissions = (normalized.permissions || []).filter((item) => !BACKSTAGE_ACCOUNT_PERMISSIONS.has(item));
      if (invalidPermissions.length) {
        throw new Error(`存在未授权的权限项：${invalidPermissions.join(', ')}`);
      }
    }
  }

  if (config.table === 'service_modules' && normalized.module_type !== undefined) {
    const allowedTypes = new Set(['highlight', 'service', 'shortcut']);
    if (!allowedTypes.has(normalized.module_type)) {
      throw new Error('service module type must be highlight, service or shortcut');
    }
  }

  return normalized;
}

function legacyManagementRole() {
  return `老${'板'}端`;
}

function isManagementRole(role) {
  return role === legacyManagementRole() || role === '管理端';
}

function rowToResource(config, row) {
  const item = { id: row.id };
  Object.entries(config.columns).forEach(([apiKey, column]) => {
    item[apiKey] = row[column];
  });
  item.createdAt = row.created_at;
  item.updatedAt = row.updated_at;
  return item;
}

function buildSelect(config) {
  if (config.table === 'ayis') {
    return `
      SELECT
        ayis.*,
        av.service_status,
        av.available_from,
        av.available_to,
        av.status_confirmed_at,
        CASE
          WHEN av.status_confirmed_at IS NULL THEN true
          WHEN av.status_confirmed_at < now() - interval '7 days' THEN true
          ELSE false
        END AS schedule_needs_confirmation,
        COALESCE(regions.preference_regions, ARRAY[]::text[]) AS preference_regions,
        COALESCE(services.preference_services, ARRAY[]::text[]) AS preference_services,
        pref.min_salary,
        pref.max_salary,
        (
          ayis.visible IS NOT FALSE
          AND ayis.status IN ('已认证', 'approved')
          AND COALESCE(av.service_status, 'available') = 'available'
          AND (av.available_to IS NULL OR av.available_to >= CURRENT_DATE)
        ) AS recommendable
      FROM ayis
      LEFT JOIN ayi_availability av ON av.ayi_id = ayis.id
      LEFT JOIN ayi_service_preferences pref ON pref.ayi_id = ayis.id
      LEFT JOIN (
        SELECT ayi_id, array_agg(region ORDER BY region) AS preference_regions
        FROM ayi_service_regions
        GROUP BY ayi_id
      ) regions ON regions.ayi_id = ayis.id
      LEFT JOIN (
        SELECT ast.ayi_id, array_agg(sm.title ORDER BY sm.sort, sm.id) AS preference_services
        FROM ayi_service_types ast
        JOIN service_modules sm ON sm.id = ast.service_module_id
        GROUP BY ast.ayi_id
      ) services ON services.ayi_id = ayis.id`;
  }
  return `SELECT * FROM ${config.table}`;
}

async function list(resource, client = db) {
  const config = getConfig(resource);
  const result = await client.query(`${buildSelect(config)} ORDER BY ${config.orderBy}`);
  return result.rows.map((row) => rowToResource(config, row));
}

async function listWhere(resource, filter = {}, client = db) {
  const config = getConfig(resource);
  const clause = filter.clause ? ` WHERE ${filter.clause}` : '';
  const result = await client.query(
    `${buildSelect(config)}${clause} ORDER BY ${config.orderBy}`,
    filter.params || []
  );
  return result.rows.map((row) => rowToResource(config, row));
}

async function findById(resource, id, client = db) {
  const config = getConfig(resource);
  const result = await client.query(`${buildSelect(config)} WHERE id = $1`, [Number(id)]);
  return result.rows[0] ? rowToResource(config, result.rows[0]) : null;
}

function makeSummary(item) {
  if (!item) return null;
  return JSON.stringify(item).slice(0, 500);
}

function actorStoreId(actor = {}) {
  return actor.storeId || (actor.store && actor.store.id) || null;
}

function actorOrganization(actor = {}) {
  return actor.organizationType || actor.organization_type || '';
}

function operationActionType(action, resource) {
  if (action === 'create') return CREATE_ACTION_TYPES[resource] || `create_${resource}`;
  if (action === 'follow_up') return 'create_follow_up';
  if (action === 'assign_operator' || action === 'unassign_operator') return 'assign_owner';
  if (action === 'complete_follow_up') return 'complete_follow_up';
  if (action === 'dispatch' || action === 'status_update') return 'update_business_status';
  if (action === 'update') return UPDATE_ACTION_TYPES[resource] || 'update_business_status';
  return action;
}

function attributionPayload(resource, payload = {}, actor = {}) {
  if (!['ayis', 'demands', 'appointments'].includes(resource)) return payload;
  const next = Object.assign({}, payload);
  if (resource === 'demands') {
    for (const key of ['assignedOperatorId','assignedAt','assignedBy','currentOwnerAccountId','currentStoreId']) delete next[key];
  }
  const accountId = actor.id ? Number(actor.id) : null;
  const storeId = actorStoreId(actor);
  if (accountId) {
    next.createdByAccountId = next.createdByAccountId || accountId;
    next.updatedByAccountId = next.updatedByAccountId || accountId;
  }
  if (storeId) {
    next.sourceStoreId = storeId;
    next.currentStoreId = next.currentStoreId === undefined ? storeId : next.currentStoreId;
  } else {
    delete next.sourceStoreId;
  }
  return next;
}

function updateAttributionPayload(resource, payload = {}, actor = {}) {
  if (!['ayis', 'demands', 'appointments'].includes(resource)) return payload;
  const next = Object.assign({}, payload);
  if (resource === 'demands') {
    for (const key of ['assignedOperatorId','assignedAt','assignedBy','currentOwnerAccountId','currentStoreId']) delete next[key];
  }
  if (actor.id) next.updatedByAccountId = Number(actor.id);
  delete next.createdByAccountId;
  delete next.sourceStoreId;
  return next;
}

async function upsertCustomerFromDemand(client, demand, actor = {}) {
  if (!demand || !demand.phone) return null;
  const {rows:[normalized]} = await client.query('SELECT ops_normalized_phone($1) AS phone',[demand.phone]);
  const customerPhone = normalized.phone?.length >= 7 ? normalized.phone : demand.phone;
  if (normalized.phone?.length >= 7) {
    const existing = await client.query('SELECT 1 FROM customers WHERE ops_normalized_phone(phone)=$1 LIMIT 1',[normalized.phone]);
    if (existing.rowCount) return null;
  }
  const result = await client.query(
    `INSERT INTO customers (
       name, phone, source, created_by_account_id, source_store_id,
       current_owner_account_id, current_store_id, updated_by_account_id
     ) VALUES ($1,$2,$3,$4,$5,$4,$5,$4)
     ON CONFLICT (phone) DO NOTHING
     RETURNING *, true AS inserted`,
    [
      demand.customerName || demand.customer_name || 'customer',
      customerPhone,
      demand.source || 'backstage',
      actor.id ? Number(actor.id) : null,
      actorStoreId(actor)
    ]
  );
  const row = result.rows[0];
  if (row && row.inserted) {
    await writeAudit(client, 'create_customer', 'customers', row.id, null, {
      id: row.id,
      name: row.name,
      phone: row.phone,
      sourceStoreId: row.source_store_id
    }, actor);
  }
  return row;
}

async function phoneExists(resource, phone, client = db, excludedId = null, foreignStore = null) {
  if (!['ayis','demands'].includes(resource)) return false;
  const { rows:[key] } = await client.query('SELECT ops_normalized_phone($1) AS phone',[phone || '']);
  if (!key.phone || key.phone.length < 7) return false;
  const sql = resource === 'ayis'
    ? 'SELECT 1 FROM ayis WHERE ops_normalized_phone(phone)=$1 AND ($2::int IS NULL OR id<>$2)'
    : `SELECT 1 FROM demands WHERE ops_normalized_phone(phone)=$1 AND ($2::int IS NULL OR id<>$2)
       AND ($3::int IS NULL OR current_store_id IS DISTINCT FROM $3)
       UNION ALL SELECT 1 FROM customers WHERE ops_normalized_phone(phone)=$1
       AND ($3::int IS NULL OR current_store_id IS DISTINCT FROM $3)`;
  return (await client.query(sql+' LIMIT 1',resource==='ayis'?[key.phone,excludedId]:[key.phone,excludedId,foreignStore])).rowCount>0;
}

async function guardPhone(client, resource, phone, actor, id = null) {
  if (!phone || !['ayis','demands'].includes(resource)) return;
  const {rows:[key]}=await client.query('SELECT ops_normalized_phone($1) AS phone',[phone]);
  if (!key.phone || key.phone.length<7) return;
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',[resource,key.phone]);
  if ((resource==='ayis' || actorStoreId(actor)) &&
      await phoneExists(resource,phone,client,id,resource==='demands'?actorStoreId(actor):null)) {
    throw Object.assign(new Error('手机号已存在，请联系总部核对'),{status:409,safe:true});
  }
}

async function guardSignedOrder(client, id, payload, remove = false) {
  const {rows:[order]}=await client.query(
    `SELECT o.price,o.contract_status,o.pay_status,o.order_no,
       EXISTS(SELECT 1 FROM ops_deals d WHERE d.order_id=o.id) AS linked
       FROM orders o WHERE id=$1 FOR UPDATE`,[id]);
  if (!order || (!order.linked && !['已签单','已签约','已签合同'].includes(order.contract_status))) return;
  if (remove || Object.entries({price:'price',contractStatus:'contract_status',payStatus:'pay_status',orderNo:'order_no'})
    .some(([field,column])=>payload[field]!==undefined && String(payload[field]??'')!==String(order[column]??''))) {
    throw Object.assign(new Error('已签单订单的金额及收款状态已锁定，请使用业务台账'),{status:409,safe:true});
  }
}

function serviceModuleAuditResource(item) {
  if (!item || !item.moduleType) return 'serviceModules';
  return {
    highlight: 'serviceModuleDescriptions',
    service: 'serviceModuleHousekeeping',
    shortcut: 'serviceModuleQuickEntries'
  }[item.moduleType] || 'serviceModules';
}

function auditResourceName(resource, item) {
  if (resource === 'serviceModules') return serviceModuleAuditResource(item);
  return resource;
}

function withoutCertificates(record) {
  if (!record) return record;
  const safe = { ...record };
  delete safe.image;
  for (const key of ['idCardImage', 'healthCertImage', 'skillCertImage', 'id_card_image', 'health_cert_image', 'skill_cert_image']) {
    delete safe[key];
  }
  return safe;
}

async function writeAudit(client, action, resource, id, before, after, actor = {}) {
  if (resource === 'ayis') {
    before = withoutCertificates(before);
    after = withoutCertificates(after);
  }
  await client.query(
    `INSERT INTO audit_logs (
      actor, actor_role, action, entity_type, resource_type, resource_id_text,
      before_data, after_data, before_summary, after_summary,
      actor_account_id, actor_name_snapshot, actor_role_snapshot, actor_store_id_snapshot,
      actor_organization_snapshot, action_type, resource_id_text_v2, occurred_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11,$12,$13,$14,$15,$16,$17,now())`,
    [
      actor.name || 'system',
      actor.role || null,
      action,
      resource,
      resource,
      String(id),
      before ? JSON.stringify(before) : null,
      after ? JSON.stringify(after) : null,
      makeSummary(before),
      makeSummary(after),
      actor.id ? Number(actor.id) : null,
      actor.name || 'system',
      actor.role || null,
      actorStoreId(actor),
      actorOrganization(actor),
      operationActionType(action, resource),
      String(id)
    ]
  );
}

function prepareAyiMedia(payload, actor, before = {}) {
  const reject = (message,status=400) => { throw Object.assign(new Error(message),{status,safe:true}); };
  const next = {...before,...payload};
  for (const [flag,field] of [['imageAuthorized','image'],['skillVerified','skillCertImage']]) {
    if (Object.hasOwn(payload,flag)) {
      if (actor?.role!=='boss') reject('仅总部可确认照片授权及证书核验',403);
      if (typeof payload[flag]!=='boolean') reject('核验选项无效');
      if (payload[flag] && !payload[field]) reject('请确认当前图片');
    } else if (next[field]!==before[field]) payload[flag]=false;
  }
  if (payload.skillVerified===true) require('./teachers').validatePhoto(next.skillCertImage);
  if (next.image && (next.image!==before.image || payload.imageAuthorized===true)) {
    require('./teachers').validatePhoto(next.image);
  }
  if (next.image && (payload.imageAuthorized ?? before.imageAuthorized) &&
      [next.idCardImage,next.healthCertImage,next.skillCertImage].includes(next.image)) {
    reject('内部证件不能用作公开职业照');
  }
}

async function create(resource, payload, actor) {
  const config = getConfig(resource);
  return db.transaction(async (client) => {
    if (resource==='stores') validateStorePoint(payload);
    if (resource==='ayis') prepareAyiMedia(payload,actor);
    await guardPhone(client, resource, payload.phone, actor);
    const attributedPayload = attributionPayload(resource, payload, actor);
    const normalized = normalizePayload(config, attributedPayload, false);
    const columns = Object.keys(normalized);
    const values = Object.values(normalized);
    const placeholders = values.map((_, index) => `$${index + 1}`);
    const result = await client.query(
      `INSERT INTO ${config.table} (${columns.join(', ')}) VALUES (${placeholders.join(', ')}) RETURNING *`,
      values
    );
    const created = rowToResource(config, result.rows[0]);
    await syncSequence(client, config.table);
    if (resource === 'demands') {
      await upsertCustomerFromDemand(client, created, actor);
    }
    await writeAudit(client, 'create', auditResourceName(resource, created), created.id, null, created, actor);
    if (resource === 'ayis' && created.businessStatus) {
      await writeAudit(client,'ayi_business_status','ayiBusinessStatus',created.id,null,{业务状态:created.businessStatus},actor);
    }
    return created;
  });
}

async function update(resource, id, payload, actor) {
  const config = getConfig(resource);
  return db.transaction(async (client) => {
    if (resource === 'ayis') {
      await client.query('SELECT id FROM ayis WHERE id=$1 FOR UPDATE',[id]);
    }
    if (resource === 'orders') await guardSignedOrder(client,id,payload);
    if (resource === 'ayis' && actor?.role === 'store_staff') {
      const {rows:[ayi]}=await client.query('SELECT current_owner_account_id FROM ayis WHERE id=$1 FOR UPDATE',[id]);
      if (ayi?.current_owner_account_id && Number(ayi.current_owner_account_id)!==Number(actor.id)) {
        throw Object.assign(new Error('阿姨档案由其他老师维护'),{status:403,safe:true});
      }
    }
    const before = await findById(resource, id, client);
    if (!before) return null;
    if (resource==='stores') validateStorePoint(payload,before);
    if (resource==='ayis') prepareAyiMedia(payload,actor,before);
    if (payload.phone !== undefined && payload.phone !== before.phone) {
      await guardPhone(client, resource, payload.phone, actor, Number(id));
    }

    const attributedPayload = updateAttributionPayload(resource, payload, actor);
    const normalized = normalizePayload(config, attributedPayload, true);
    const columns = Object.keys(normalized).filter((column) => column !== 'id');
    if (!columns.length) return before;

    const values = columns.map((column) => normalized[column]);
    const assignments = columns.map((column, index) => `${column} = $${index + 1}`);
    values.push(Number(id));
    const result = await client.query(
      `UPDATE ${config.table} SET ${assignments.join(', ')} WHERE id = $${values.length} RETURNING *`,
      values
    );
    const updated = rowToResource(config, result.rows[0]);
    await writeAudit(client, 'update', auditResourceName(resource, updated), updated.id, before, updated, actor);
    if (resource === 'ayis' && before.businessStatus !== updated.businessStatus) {
      await writeAudit(client,'ayi_business_status','ayiBusinessStatus',id,{业务状态:before.businessStatus},{业务状态:updated.businessStatus},actor);
    }
    return updated;
  });
}

async function remove(resource, id, actor) {
  const config = getConfig(resource);
  return db.transaction(async (client) => {
    if (resource === 'orders') await guardSignedOrder(client,id,{},true);
    const before = await findById(resource, id, client);
    if (!before) return false;

    if (resource === 'accounts' && isManagementRole(before.role) && before.status !== '停用') {
      const remaining = await client.query(
        `SELECT count(*)::integer AS count FROM ${config.table} WHERE id <> $1 AND role IN ($2, $3) AND status <> '停用'`,
        [Number(id), legacyManagementRole(), '管理端']
      );
      if (remaining.rows[0].count <= 0) {
        throw new Error('至少保留一个启用的管理端账号');
      }
    }

    await client.query(`DELETE FROM ${config.table} WHERE id = $1`, [Number(id)]);
    await writeAudit(client, 'delete', auditResourceName(resource, before), id, before, null, actor);
    return true;
  });
}

async function syncSequence(client, table) {
  await client.query(`
    SELECT setval(
      pg_get_serial_sequence($1, 'id'),
      GREATEST((SELECT COALESCE(MAX(id), 0) FROM ${table}), 1),
      true
    )
  `, [table]);
}

module.exports = {
  create,
  phoneExists,
  findById,
  list,
  listWhere,
  remove,
  resourceConfigs,
  update,
  writeAudit
};
