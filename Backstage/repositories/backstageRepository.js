const db = require('../db');
const withoutContact = require('./ayiPublicText');
const accessControl = require('../accessControl');
const companyProfileRepository = require('./companyProfileRepository');
const resourceRepository = require('./resourceRepository');

const { OPEN_JOB_STATUSES, CERTIFIED_STATUSES, jobArea, publicJobText } = require('./miniBusinessRepository');

function publicFields(item, keys) {
  return Object.fromEntries(keys.map((key) => [key, item[key]]));
}

const publicProfileCondition = "COALESCE(ltrim(a.intro),'') NOT LIKE '演示数据%'";
const portraitCondition = `a.image_authorized AND a.image LIKE 'data:image/%'
  AND a.image IS DISTINCT FROM a.id_card_image AND a.image IS DISTINCT FROM a.health_cert_image
  AND a.image IS DISTINCT FROM a.skill_cert_image`;

async function portrait(id, version, acceptance) {
  const {rows:[row]} = await db.query(`SELECT image FROM ayis a WHERE a.id=$1
    AND a.visible AND a.status=ANY($2::text[]) AND (${portraitCondition}) AND ${publicProfileCondition}
    AND (NOT $3::boolean OR a.source IS DISTINCT FROM '验收样本') AND md5(a.image)=$4`,
    [id,CERTIFIED_STATUSES,acceptance,version]);
  return row?.image;
}

function publicAyi(item) {
  const card = publicFields(item, [
    'id', 'age', 'hometown', 'serviceType', 'experience', 'liveType', 'salary', 'availableTime',
    'skills', 'storeId', 'featured', 'featuredTitle', 'status', 'intro', 'serviceStatus', 'recommendable'
  ]);
  card.workHistory = withoutContact(item.workHistory);
  card.regions = (item.regions || []).map(withoutContact).filter(Boolean);
  card.skillStatus = item.skillStatus;
  card.startDate = item.startDate;
  card.reviews = (item.reviews || []).map(r=>({rating:r.rating,content:withoutContact(r.content)})).filter(r=>r.content);
  if (item.version) card.portraitPath = '/api/ayi-photo/'+item.id+'/'+item.version;
  for (const key of ['hometown','intro','availableTime','liveType','featuredTitle','serviceType','salary']) {
    card[key] = withoutContact(card[key]);
  }
  if (Array.isArray(card.skills)) card.skills = card.skills.map(withoutContact).filter(Boolean);
  card.name = item.name ? `${item.name.slice(0, 1)}阿姨` : '家政员';
  return card;
}

function publicJob(item) {
  return {
    id: item.id,
    serviceType: publicJobText(item.serviceType),
    city: jobArea(item.city, item.address),
    startTime: publicJobText(item.startTime),
    budget: publicJobText(item.budget),
    status: item.status
  };
}

async function getMiniprogramData(acceptance = false) {
  const [ayis, demands, stores, serviceModules, banners, companyProfile] = await Promise.all([
    // Keep identity documents, contact details and internal notes out of catalog queries.
    db.query(`SELECT a.id, a.name, a.age, a.hometown, a.service_type AS "serviceType",
        a.experience, a.live_type AS "liveType", a.salary, a.available_time AS "availableTime",
        a.skills, a.store_id AS "storeId", a.featured, a.featured_title AS "featuredTitle",
        a.status, a.intro, a.work_history AS "workHistory", av.service_status AS "serviceStatus",
        CASE WHEN ${portraitCondition} THEN md5(a.image) END AS version,
        CASE WHEN nullif(a.skill_cert_image,'') IS NULL THEN '未提供'
          WHEN a.skill_verified THEN '已核验' ELSE '待核验' END AS "skillStatus",
        to_char(greatest(av.available_from,pref.earliest_start_date),'YYYY-MM-DD') AS "startDate",
        ARRAY(SELECT region FROM ayi_service_regions WHERE ayi_id=a.id ORDER BY region) AS regions,
        (SELECT json_agg(r) FROM (SELECT v.rating,v.content FROM ayi_review_links l
          JOIN reviews v ON v.id=l.review_id WHERE l.ayi_id=a.id AND v.status='visible'
          ORDER BY v.id DESC LIMIT 10) r) AS reviews,
        (COALESCE(av.service_status, 'available') = 'available'
          AND (av.available_to IS NULL OR av.available_to >= CURRENT_DATE)) AS recommendable
      FROM ayis a LEFT JOIN ayi_availability av ON av.ayi_id = a.id
      LEFT JOIN ayi_service_preferences pref ON pref.ayi_id=a.id
      WHERE a.status = ANY($1::text[]) AND a.visible IS TRUE AND ${publicProfileCondition}
        AND (NOT $2::boolean OR a.source IS DISTINCT FROM '验收样本')
      ORDER BY a.updated_at DESC, a.id DESC`, [CERTIFIED_STATUSES,acceptance]),
    db.query(`SELECT id, service_type AS "serviceType", city, address, start_time AS "startTime", budget, status
      FROM demands WHERE status = ANY($1::text[])
        AND (NOT $2::boolean OR source IS DISTINCT FROM '验收样本')
      ORDER BY updated_at DESC, id DESC`, [OPEN_JOB_STATUSES,acceptance]),
    acceptance
      ? db.query('SELECT id,visible,latitude,longitude,can_stay AS "canStay" FROM stores WHERE visible IS TRUE ORDER BY id')
          .then(result=>result.rows.map(row=>({...row,latitude:row.latitude===null ? null : Number(row.latitude),
            longitude:row.longitude===null ? null : Number(row.longitude)})))
      : resourceRepository.list('stores'),
    resourceRepository.list('serviceModules'),
    resourceRepository.list('banners'),
    companyProfileRepository.getProfile()
  ]);

  return {
    source: 'postgres',
    ayis: ayis.rows.map(publicAyi),
    demands: demands.rows.map(publicJob),
    stores: stores.filter((item) => item.visible !== false),
    serviceModules: serviceModules.filter((item) => item.visible !== false)
      .map(item=>publicFields(item,['id','title','summary','image','moduleType','iconText','iconImage','theme','targetType','targetValue','sort','visible']))
      .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0)),
    banners: banners.filter((item) => item.visible !== false)
      .map(item=>publicFields(item,['id','title','subtitle','image','targetType','sort','visible']))
      .map(item=>acceptance && /^(\d)\1{3,}$/.test(item.subtitle || '') ? {...item,subtitle:''} : item)
      .sort((a, b) => Number(a.sort || 0) - Number(b.sort || 0)),
    companyProfile: companyProfileRepository.publicProfile(companyProfile)
  };
}

function rowsToNameValue(rows) {
  return rows.map((row) => ({ name: row.name || '未填写', value: Number(row.value) || 0 }));
}

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function parseDateInput(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return null;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getDashboardRange(filters = {}) {
  const today = new Date();
  const utcToday = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const preset = filters.preset || 'today';
  let start = utcToday;
  let end = utcToday;
  let label = '今日';

  if (preset === 'yesterday') {
    start = addDays(utcToday, -1);
    end = addDays(utcToday, -1);
    label = '昨日';
  } else if (preset === 'last7') {
    start = addDays(utcToday, -6);
    label = '近 7 天';
  } else if (preset === 'last30') {
    start = addDays(utcToday, -29);
    label = '近 30 天';
  } else if (preset === 'month') {
    start = new Date(Date.UTC(utcToday.getUTCFullYear(), utcToday.getUTCMonth(), 1));
    label = '本月';
  } else if (preset === 'lastMonth') {
    start = new Date(Date.UTC(utcToday.getUTCFullYear(), utcToday.getUTCMonth() - 1, 1));
    end = new Date(Date.UTC(utcToday.getUTCFullYear(), utcToday.getUTCMonth(), 0));
    label = '上月';
  } else if (preset === 'custom') {
    const customStart = parseDateInput(filters.startDate);
    const customEnd = parseDateInput(filters.endDate);
    if (customStart && customEnd && customStart <= customEnd) {
      start = customStart;
      end = customEnd;
      label = `${toDateString(start)} 至 ${toDateString(end)}`;
    }
  }

  const dayCount = Math.max(1, Math.round((end - start) / 86400000) + 1);
  return {
    preset,
    startDate: toDateString(start),
    endDate: toDateString(end),
    previousStartDate: toDateString(addDays(start, -dayCount)),
    previousEndDate: toDateString(addDays(start, -1)),
    label,
    dayCount
  };
}

function dashboardNumber(value) {
  return Number(value) || 0;
}

function dashboardDelta(current, previous) {
  const diff = dashboardNumber(current) - dashboardNumber(previous);
  if (!previous) return { diff, text: diff === 0 ? '较上一周期持平' : `较上一周期 ${diff > 0 ? '+' : ''}${diff}` };
  const rate = Math.round((diff / Number(previous)) * 100);
  return { diff, rate, text: `较上一周期 ${diff > 0 ? '+' : ''}${diff} (${rate > 0 ? '+' : ''}${rate}%)` };
}

function effectiveAuditWhereClause(alias = 'audit_logs') {
  return `${alias}.action IN ('create','update','dispatch','recommend','expire','customer_confirm','customer_reject','assign','follow_up','status_update')
    AND COALESCE(${alias}.resource_type, ${alias}.entity_type, '') NOT IN ('auditLogs','auth_sessions')
    AND COALESCE(${alias}.resource_type, ${alias}.entity_type, '') <> ''
    AND ${alias}.action NOT IN ('login','logout','export','view','search','page')`;
}

function normalizeDashboardMetric(metric) {
  const allowed = new Set([
    'customersTotal',
    'ayisTotal',
    'demandsTotal',
    'todayCustomers',
    'todayAyis',
    'rangeCustomers',
    'rangeAyis',
    'ayiStatus',
    'effectiveOperations'
  ]);
  return allowed.has(metric) ? metric : 'customersTotal';
}

function normalizeCompareMetric(metric) {
  const allowed = new Set(['newCustomers', 'newAyis', 'newDemands', 'followUps', 'appointments', 'effectiveOperations']);
  return allowed.has(metric) ? metric : 'effectiveOperations';
}

function buildDashboardCards(counts, previousCounts, range, ayiStatusRows) {
  const statusText = ayiStatusRows
    .slice(0, 5)
    .map((row) => `${row.name || '未填写'} ${Number(row.value) || 0}`)
    .join(' / ');
  const definitions = [
    ['customersTotal', '客户总数', counts.customer_count, previousCounts.customer_count, '按客户需求手机号去重，统计至当前日期范围结束日'],
    ['ayisTotal', '阿姨总数', counts.ayi_count, previousCounts.ayi_count, '阿姨资料累计数量'],
    ['demandsTotal', '客户需求总数', counts.demand_count, previousCounts.demand_count, '客户需求累计数量'],
    ['todayCustomers', '今日新增客户', counts.today_customers, counts.yesterday_customers, '按今日新建需求手机号去重'],
    ['todayAyis', '今日新增阿姨', counts.today_ayis, counts.yesterday_ayis, '今日录入阿姨资料'],
    ['rangeCustomers', '范围新增客户', counts.range_customers, previousCounts.range_customers, `统计范围：${range.label}`],
    ['rangeAyis', '范围新增阿姨', counts.range_ayis, previousCounts.range_ayis, `统计范围：${range.label}`],
    ['ayiStatus', '阿姨状态概览', counts.ayi_count, previousCounts.ayi_count, statusText || '暂无服务状态数据']
  ];

  return definitions.map(([key, label, value, previousValue, note]) => ({
    key,
    label,
    value: dashboardNumber(value),
    note,
    rangeLabel: range.label,
    delta: dashboardDelta(value, previousValue)
  }));
}

async function getDashboard(filters = {}) {
  const range = getDashboardRange(filters);
  const metric = normalizeDashboardMetric(filters.metric);
  const compareMetric = normalizeCompareMetric(filters.compareMetric);
  const pageSize = Math.min(Math.max(Number(filters.pageSize) || 20, 1), 100);
  const page = Math.max(Number(filters.page) || 1, 1);
  const offset = (page - 1) * pageSize;
  const detailFilters = {
    storeName: filters.storeName || '',
    status: filters.status || '',
    serviceType: filters.serviceType || '',
    keyword: filters.keyword || ''
  };

  const countSql = `
    SELECT
      (SELECT count(DISTINCT phone) FROM demands WHERE created_at < ($2::date + INTERVAL '1 day')) AS customer_count,
      (SELECT count(*) FROM demands WHERE created_at < ($2::date + INTERVAL '1 day')) AS demand_count,
      (SELECT count(*) FROM ayis WHERE created_at < ($2::date + INTERVAL '1 day')) AS ayi_count,
      (SELECT count(DISTINCT phone) FROM demands WHERE created_at >= CURRENT_DATE AND created_at < (CURRENT_DATE + INTERVAL '1 day')) AS today_customers,
      (SELECT count(*) FROM ayis WHERE created_at >= CURRENT_DATE AND created_at < (CURRENT_DATE + INTERVAL '1 day')) AS today_ayis,
      (SELECT count(DISTINCT phone) FROM demands WHERE created_at >= (CURRENT_DATE - INTERVAL '1 day') AND created_at < CURRENT_DATE) AS yesterday_customers,
      (SELECT count(*) FROM ayis WHERE created_at >= (CURRENT_DATE - INTERVAL '1 day') AND created_at < CURRENT_DATE) AS yesterday_ayis,
      (SELECT count(DISTINCT phone) FROM demands WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')) AS range_customers,
      (SELECT count(*) FROM ayis WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')) AS range_ayis,
      (SELECT count(*) FROM audit_logs WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day') AND ${effectiveAuditWhereClause('audit_logs')}) AS effective_operations
  `;
  const [countsResult, previousCountsResult, demandStatuses, ayiStatuses, serviceTypes, trends, storeComparison, details] = await Promise.all([
    db.query(countSql, [range.startDate, range.endDate]),
    db.query(countSql, [range.previousStartDate, range.previousEndDate]),
    db.query(`
      SELECT status AS name, count(*) AS value
      FROM demands
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
      GROUP BY status
      ORDER BY value DESC, status ASC
    `, [range.startDate, range.endDate]),
    db.query(`
      SELECT COALESCE(av.service_status, ayis.status, '未填写') AS name, count(*) AS value
      FROM ayis
      LEFT JOIN ayi_availability av ON av.ayi_id = ayis.id
      WHERE ayis.created_at < ($1::date + INTERVAL '1 day')
      GROUP BY COALESCE(av.service_status, ayis.status, '未填写')
      ORDER BY value DESC, name ASC
    `, [range.endDate]),
    db.query(`
      SELECT service_type AS name, count(*) AS value
      FROM (
        SELECT service_type FROM demands WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
        UNION ALL
        SELECT service_type FROM ayis WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
      ) source
      GROUP BY service_type
      ORDER BY value DESC, service_type ASC
    `, [range.startDate, range.endDate]),
    getDashboardTrends(range),
    getDashboardStoreComparison(compareMetric, range),
    getDashboardDetails(metric, range, detailFilters, pageSize, offset)
  ]);

  const counts = countsResult.rows[0] || {};
  const previousCounts = previousCountsResult.rows[0] || {};
  const cards = buildDashboardCards(counts, previousCounts, range, rowsToNameValue(ayiStatuses.rows));

  return {
    source: 'postgres',
    range,
    activeMetric: metric,
    compareMetric,
    cards,
    distributions: {
      demandStatuses: rowsToNameValue(demandStatuses.rows),
      ayiStatuses: rowsToNameValue(ayiStatuses.rows),
      serviceTypes: rowsToNameValue(serviceTypes.rows)
    },
    trends,
    storeComparison,
    details,
    tables: [
      { title: '客户需求状态分布', rows: rowsToNameValue(demandStatuses.rows) },
      { title: '阿姨状态分布', rows: rowsToNameValue(ayiStatuses.rows) },
      { title: '服务类型分布', rows: rowsToNameValue(serviceTypes.rows) }
    ],
    effectiveOperationDefinition: [
      '新增客户或需求',
      '修改客户或需求有效资料',
      '新增或修改阿姨资料',
      '新增跟进记录',
      '新增或修改面试安排',
      '推荐阿姨和业务状态处理'
    ]
  };
}

async function getDashboardTrends(range) {
  const result = await db.query(`
    WITH days AS (
      SELECT generate_series($1::date, $2::date, INTERVAL '1 day')::date AS day
    )
    SELECT
      to_char(days.day, 'YYYY-MM-DD') AS date,
      COALESCE(customers.value, 0)::integer AS "newCustomers",
      COALESCE(ayis.value, 0)::integer AS "newAyis",
      COALESCE(demands.value, 0)::integer AS "newDemands",
      COALESCE(ops.value, 0)::integer AS "effectiveOperations"
    FROM days
    LEFT JOIN (
      SELECT created_at::date AS day, count(DISTINCT phone) AS value
      FROM demands
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
      GROUP BY created_at::date
    ) customers ON customers.day = days.day
    LEFT JOIN (
      SELECT created_at::date AS day, count(*) AS value
      FROM ayis
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
      GROUP BY created_at::date
    ) ayis ON ayis.day = days.day
    LEFT JOIN (
      SELECT created_at::date AS day, count(*) AS value
      FROM demands
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
      GROUP BY created_at::date
    ) demands ON demands.day = days.day
    LEFT JOIN (
      SELECT created_at::date AS day, count(*) AS value
      FROM audit_logs
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
        AND ${effectiveAuditWhereClause('audit_logs')}
      GROUP BY created_at::date
    ) ops ON ops.day = days.day
    ORDER BY days.day ASC
  `, [range.startDate, range.endDate]);
  return result.rows;
}

async function getDashboardStoreComparison(metric, range) {
  const queries = {
    newCustomers: `
      SELECT '未归属' AS "storeName", count(DISTINCT phone)::integer AS value
      FROM demands
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
    `,
    newAyis: `
      SELECT COALESCE(stores.name, '未归属') AS "storeName", count(ayis.id)::integer AS value
      FROM ayis
      LEFT JOIN stores ON stores.id = ayis.store_id
      WHERE ayis.created_at >= $1::date AND ayis.created_at < ($2::date + INTERVAL '1 day')
      GROUP BY COALESCE(stores.name, '未归属')
    `,
    newDemands: `
      SELECT '未归属' AS "storeName", count(*)::integer AS value
      FROM demands
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
    `,
    followUps: `
      SELECT '未归属' AS "storeName", count(*)::integer AS value
      FROM demand_follow_ups
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
    `,
    appointments: `
      SELECT '未归属' AS "storeName", count(*)::integer AS value
      FROM appointments
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
    `,
    effectiveOperations: `
      SELECT '未归属' AS "storeName", count(*)::integer AS value
      FROM audit_logs
      WHERE created_at >= $1::date AND created_at < ($2::date + INTERVAL '1 day')
        AND ${effectiveAuditWhereClause('audit_logs')}
    `
  };
  const result = await db.query(`
    SELECT "storeName", COALESCE(value, 0)::integer AS value
    FROM (${queries[metric] || queries.effectiveOperations}) source
    WHERE COALESCE(value, 0) > 0
    ORDER BY value DESC, "storeName" ASC
  `, [range.startDate, range.endDate]);
  return result.rows;
}

function addDashboardFilter(where, params, value, clause) {
  if (value === undefined || value === null || value === '') return;
  params.push(value);
  where.push(clause.replace(/\?/g, `$${params.length}`));
}

async function getDashboardDetails(metric, range, filters, pageSize, offset) {
  if (metric === 'ayisTotal' || metric === 'rangeAyis' || metric === 'todayAyis' || metric === 'ayiStatus') {
    return getDashboardAyiDetails(metric, range, filters, pageSize, offset);
  }
  if (metric === 'effectiveOperations') {
    return getDashboardOperationDetails(range, filters, pageSize, offset);
  }
  return getDashboardDemandDetails(metric, range, filters, pageSize, offset);
}

async function getDashboardDemandDetails(metric, range, filters, pageSize, offset) {
  const params = [];
  const where = [];
  if (metric === 'todayCustomers') {
    where.push(`demands.created_at >= CURRENT_DATE AND demands.created_at < (CURRENT_DATE + INTERVAL '1 day')`);
  } else if (metric === 'rangeCustomers') {
    addDashboardFilter(where, params, range.startDate, 'demands.created_at >= ?::date');
    addDashboardFilter(where, params, range.endDate, 'demands.created_at < (?::date + INTERVAL \'1 day\')');
  } else {
    addDashboardFilter(where, params, range.endDate, 'demands.created_at < (?::date + INTERVAL \'1 day\')');
  }
  addDashboardFilter(where, params, filters.status, 'demands.status = ?');
  addDashboardFilter(where, params, filters.serviceType, 'demands.service_type = ?');
  if (filters.keyword) {
    addDashboardFilter(where, params, `%${filters.keyword}%`, `(demands.customer_name ILIKE ? OR demands.phone ILIKE ? OR demands.service_type ILIKE ?)`);
  }
  if (filters.storeName && filters.storeName !== '未归属') where.push('1 = 0');
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  params.push(pageSize, offset);
  const limitParam = `$${params.length - 1}`;
  const offsetParam = `$${params.length}`;
  const result = await db.query(`
    SELECT
      count(*) OVER()::integer AS total,
      demands.id,
      demands.customer_name AS name,
      demands.phone,
      demands.service_type AS "serviceType",
      demands.status,
      '未归属' AS "storeName",
      COALESCE(accounts.username, demands.consultant, '-') AS "operator",
      demands.created_at AS "createdAt"
    FROM demands
    LEFT JOIN user_accounts accounts ON accounts.id = demands.assigned_operator_id
    ${whereSql}
    ORDER BY demands.created_at DESC, demands.id DESC
    LIMIT ${limitParam} OFFSET ${offsetParam}
  `, params);
  return {
    type: 'demands',
    page: Math.floor(offset / pageSize) + 1,
    pageSize,
    total: result.rows[0] ? Number(result.rows[0].total) : 0,
    rows: result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      serviceType: row.serviceType,
      status: row.status,
      storeName: row.storeName,
      operator: row.operator,
      createdAt: row.createdAt
    }))
  };
}

async function getDashboardAyiDetails(metric, range, filters, pageSize, offset) {
  const params = [];
  const where = [];
  if (metric === 'todayAyis') {
    where.push(`ayis.created_at >= CURRENT_DATE AND ayis.created_at < (CURRENT_DATE + INTERVAL '1 day')`);
  } else if (metric === 'rangeAyis') {
    addDashboardFilter(where, params, range.startDate, 'ayis.created_at >= ?::date');
    addDashboardFilter(where, params, range.endDate, 'ayis.created_at < (?::date + INTERVAL \'1 day\')');
  } else {
    addDashboardFilter(where, params, range.endDate, 'ayis.created_at < (?::date + INTERVAL \'1 day\')');
  }
  addDashboardFilter(where, params, filters.status, `COALESCE(av.service_status, ayis.status, '未填写') = ?`);
  addDashboardFilter(where, params, filters.serviceType, 'ayis.service_type = ?');
  addDashboardFilter(where, params, filters.storeName === '未归属' ? null : filters.storeName, 'stores.name = ?');
  if (filters.storeName === '未归属') where.push('stores.id IS NULL');
  if (filters.keyword) {
    addDashboardFilter(where, params, `%${filters.keyword}%`, `(ayis.name ILIKE ? OR ayis.phone ILIKE ? OR ayis.service_type ILIKE ?)`);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  params.push(pageSize, offset);
  const limitParam = `$${params.length - 1}`;
  const offsetParam = `$${params.length}`;
  const result = await db.query(`
    SELECT
      count(*) OVER()::integer AS total,
      ayis.id,
      ayis.name,
      ayis.phone,
      ayis.service_type AS "serviceType",
      COALESCE(av.service_status, ayis.status, '未填写') AS status,
      COALESCE(stores.name, '未归属') AS "storeName",
      ayis.source AS "operator",
      ayis.created_at AS "createdAt"
    FROM ayis
    LEFT JOIN stores ON stores.id = ayis.store_id
    LEFT JOIN ayi_availability av ON av.ayi_id = ayis.id
    ${whereSql}
    ORDER BY ayis.created_at DESC, ayis.id DESC
    LIMIT ${limitParam} OFFSET ${offsetParam}
  `, params);
  return {
    type: 'ayis',
    page: Math.floor(offset / pageSize) + 1,
    pageSize,
    total: result.rows[0] ? Number(result.rows[0].total) : 0,
    rows: result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      serviceType: row.serviceType,
      status: row.status,
      storeName: row.storeName,
      operator: row.operator,
      createdAt: row.createdAt
    }))
  };
}

async function getDashboardOperationDetails(range, filters, pageSize, offset) {
  const params = [];
  const where = [effectiveAuditWhereClause('audit_logs')];
  addDashboardFilter(where, params, range.startDate, 'audit_logs.created_at >= ?::date');
  addDashboardFilter(where, params, range.endDate, 'audit_logs.created_at < (?::date + INTERVAL \'1 day\')');
  addDashboardFilter(where, params, filters.status, 'audit_logs.action = ?');
  if (filters.keyword) {
    addDashboardFilter(where, params, `%${filters.keyword}%`, `(audit_logs.actor ILIKE ? OR audit_logs.action ILIKE ? OR COALESCE(audit_logs.resource_type, audit_logs.entity_type, '') ILIKE ?)`);
  }
  if (filters.storeName && filters.storeName !== '未归属') where.push('1 = 0');
  const whereSql = `WHERE ${where.join(' AND ')}`;
  params.push(pageSize, offset);
  const limitParam = `$${params.length - 1}`;
  const offsetParam = `$${params.length}`;
  const result = await db.query(`
    SELECT
      count(*) OVER()::integer AS total,
      audit_logs.id,
      audit_logs.actor AS name,
      audit_logs.action AS status,
      COALESCE(audit_logs.resource_type, audit_logs.entity_type, '-') AS "serviceType",
      '未归属' AS "storeName",
      audit_logs.actor AS "operator",
      audit_logs.created_at AS "createdAt"
    FROM audit_logs
    ${whereSql}
    ORDER BY audit_logs.created_at DESC
    LIMIT ${limitParam} OFFSET ${offsetParam}
  `, params);
  return {
    type: 'operations',
    page: Math.floor(offset / pageSize) + 1,
    pageSize,
    total: result.rows[0] ? Number(result.rows[0].total) : 0,
    rows: result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      phone: '',
      serviceType: row.serviceType,
      status: row.status,
      storeName: row.storeName,
      operator: row.operator,
      createdAt: row.createdAt
    }))
  };
}

async function createDispatch(payload, actor) {
  if (!payload || !payload.ayiName) {
    throw new Error('ayiName is required');
  }

  return db.transaction(async (client) => {
    const requests = require('./writeRequests');
    const { requestKey, ...input } = payload;
    const request = await requests.reserve(client, actor.id, 'order_dispatch', requestKey, input);
    if (request?.resultId) {
      const existing = await resourceRepository.findById('orderDispatches', request.resultId, client);
      if (!existing) throw requests.requestError('原派单记录不存在', 409);
      return existing;
    }
    let orderId = payload.orderId ? Number(payload.orderId) : null;
    if (!orderId && payload.orderNo) {
      const order = await client.query('SELECT id FROM orders WHERE order_no = $1', [payload.orderNo]);
      orderId = order.rows[0] ? order.rows[0].id : null;
    }

    const result = await client.query(
      `INSERT INTO order_dispatches (order_id, order_no, ayi_name, ayi_phone, dispatch_type, status, assigned_by, note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [
        orderId,
        payload.orderNo || null,
        payload.ayiName,
        payload.ayiPhone || null,
        payload.dispatchType || '人工派单',
        payload.status || '已派单',
        payload.assignedBy || actor.name || '后台',
        payload.note || null
      ]
    );

    const dispatch = result.rows[0];
    await resourceRepository.writeAudit(client, 'dispatch', 'order_dispatches', dispatch.id, null, dispatch, actor);
    await requests.complete(client, request, dispatch.id);
    return {
      id: dispatch.id,
      orderId: dispatch.order_id,
      orderNo: dispatch.order_no,
      ayiName: dispatch.ayi_name,
      ayiPhone: dispatch.ayi_phone,
      dispatchType: dispatch.dispatch_type,
      status: dispatch.status,
      assignedBy: dispatch.assigned_by,
      note: dispatch.note,
      createdAt: dispatch.created_at,
      updatedAt: dispatch.updated_at
    };
  });
}

async function listDispatches(filter = null) {
  const clause = filter && filter.clause ? ` WHERE ${filter.clause}` : '';
  const result = await db.query(
    `SELECT * FROM order_dispatches${clause} ORDER BY created_at DESC, id DESC`,
    filter ? (filter.params || []) : []
  );
  return result.rows.map((row) => ({
    id: row.id,
    orderId: row.order_id,
    orderNo: row.order_no,
    ayiName: row.ayi_name,
    ayiPhone: row.ayi_phone,
    dispatchType: row.dispatch_type,
    status: row.status,
    assignedBy: row.assigned_by,
    note: row.note,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }));
}

const SENSITIVE_KEYS = new Set([
  'password',
  'password_hash',
  'token',
  'access_token',
  'refresh_token',
  'session',
  'session_key',
  'openid',
  'secret',
  'appsecret',
  'private_key',
  'authorization',
  'cookie',
  'customer_access_token_hash'
]);

function isSensitiveKey(key) {
  const normalized = String(key || '').toLowerCase();
  return SENSITIVE_KEYS.has(normalized) || normalized.includes('password') || normalized.includes('token');
}

function sanitizeAuditValue(value) {
  if (Array.isArray(value)) return value.map(sanitizeAuditValue);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    isSensitiveKey(key) ? '[已隐藏]' : sanitizeAuditValue(item)
  ]));
}

function buildAuditFilters(filters = {}) {
  const where = [];
  const values = [];

  function add(value, clause) {
    if (value === undefined || value === null || value === '') return;
    values.push(value);
    where.push(clause.replace('?', `$${values.length}`));
  }

  if (filters.actor) add(`%${filters.actor}%`, 'actor ILIKE ?');
  if (filters.role) add(filters.role, 'actor_role = ?');
  if (filters.action) add(filters.action, 'action = ?');
  if (filters.entityType) {
    values.push(filters.entityType, filters.entityType);
    where.push(`(entity_type = $${values.length - 1} OR resource_type = $${values.length})`);
  }
  add(filters.startTime, 'created_at >= ?');
  add(filters.endTime, 'created_at <= ?');

  if (filters.keyword) {
    values.push(`%${filters.keyword}%`);
    where.push(`(
      actor ILIKE $${values.length}
      OR actor_role ILIKE $${values.length}
      OR action ILIKE $${values.length}
      OR entity_type ILIKE $${values.length}
      OR resource_type ILIKE $${values.length}
      OR resource_id_text ILIKE $${values.length}
      OR before_summary ILIKE $${values.length}
      OR after_summary ILIKE $${values.length}
    )`);
  }

  return {
    clause: where.length ? `WHERE ${where.join(' AND ')}` : '',
    values
  };
}

function auditRowToClient(row) {
  return {
    id: row.id,
    actor: row.actor,
    actorRole: row.actorRole,
    action: row.action,
    entityType: row.entityType,
    resourceType: row.resourceType,
    resourceId: row.resourceId,
    beforeSummary: row.beforeSummary,
    afterSummary: row.afterSummary,
    beforeData: sanitizeAuditValue(row.beforeData),
    afterData: sanitizeAuditValue(row.afterData),
    createdAt: row.createdAt
  };
}

async function listAuditLogs(filters = {}) {
  const page = Math.max(1, Number(filters.page) || 1);
  const requestedPageSize = Number(filters.pageSize) || Number(filters.limit) || 20;
  const pageSize = Math.min(100, Math.max(1, requestedPageSize));
  const offset = (page - 1) * pageSize;
  const built = buildAuditFilters(filters);
  const countResult = await db.query(
    `SELECT count(*) AS total FROM audit_logs ${built.clause}`,
    built.values
  );
  const result = await db.query(
    `SELECT id, actor, actor_role AS "actorRole", action, entity_type AS "entityType",
            resource_type AS "resourceType", resource_id_text AS "resourceId",
            before_data AS "beforeData", after_data AS "afterData",
            before_summary AS "beforeSummary", after_summary AS "afterSummary",
            created_at AS "createdAt"
     FROM audit_logs
     ${built.clause}
     ORDER BY created_at DESC
     LIMIT $${built.values.length + 1}
     OFFSET $${built.values.length + 2}`,
    built.values.concat([pageSize, offset])
  );
  const total = Number(countResult.rows[0].total) || 0;
  return {
    items: result.rows.map(auditRowToClient),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize))
  };
}

async function listAuditLogsForExport(filters = {}) {
  const limit = Math.min(10000, Math.max(1, Number(filters.limit) || 10000));
  const built = buildAuditFilters(filters);
  const result = await db.query(
    `SELECT id, actor, actor_role AS "actorRole", action, entity_type AS "entityType",
            resource_type AS "resourceType", resource_id_text AS "resourceId",
            before_data AS "beforeData", after_data AS "afterData",
            before_summary AS "beforeSummary", after_summary AS "afterSummary",
            created_at AS "createdAt"
     FROM audit_logs
     ${built.clause}
     ORDER BY created_at DESC
     LIMIT $${built.values.length + 1}`,
    built.values.concat([limit])
  );
  return result.rows.map(auditRowToClient);
}

async function writeAuditExport(actor, filters, count) {
  await db.transaction(async (client) => {
    await resourceRepository.writeAudit(client, 'export', 'auditLogs', 'export', null, {
      filters,
      count
    }, actor);
  });
}

const ANALYTIC_ACTIONS = [
  'create_ayi',
  'create_customer',
  'create_demand',
  'create_interview',
  'create_appointment',
  'create_follow_up',
  'complete_follow_up',
  'update_business_status',
  'assign_owner',
  'review_ayi'
];

const ANALYTIC_METRICS = {
  newAyis: ['create_ayi'],
  newCustomers: ['create_customer'],
  newDemands: ['create_demand'],
  newInterviews: ['create_interview'],
  newAppointments: ['create_appointment'],
  newFollowUps: ['create_follow_up'],
  completedFollowUps: ['complete_follow_up'],
  statusChanges: ['update_business_status'],
  effectiveOperations: ANALYTIC_ACTIONS
};

function analyticsRange(filters = {}) {
  return getDashboardRange(filters);
}

function addActorScopeWhere(where, params, user, alias, { detail = false, storeId = null, mine = false } = {}) {
  const role = accessControl.canonicalRole(user && user.role);
  const scope = accessControl.dataScope(user);
  if (mine) {
    params.push(Number(user.id));
    where.push(`${alias}.actor_account_id = $${params.length}`);
    return;
  }
  if (role === 'boss') return;
  if (role === 'operator') {
    if (scope.type === 'stores') {
      params.push(scope.storeIds);
      where.push(`${alias}.actor_store_id_snapshot = ANY($${params.length}::int[])`);
    }
    return;
  }
  if (role === 'store_manager') {
    params.push(scope.storeIds);
    where.push(`${alias}.actor_store_id_snapshot = ANY($${params.length}::int[])`);
    return;
  }
  if (role === 'store_staff') {
    params.push(Number(user.id));
    where.push(`${alias}.actor_account_id = $${params.length}`);
    return;
  }
  where.push('1 = 0');
}

function addAnalyticsDateWhere(where, params, range, alias = 'audit_logs') {
  params.push(range.startDate);
  where.push(`${alias}.occurred_at >= $${params.length}::date`);
  params.push(range.endDate);
  where.push(`${alias}.occurred_at < ($${params.length}::date + INTERVAL '1 day')`);
}

function addActionWhere(where, params, metric, alias = 'audit_logs') {
  const actions = ANALYTIC_METRICS[metric] || ANALYTIC_ACTIONS;
  params.push(actions);
  where.push(`${alias}.action_type = ANY($${params.length}::text[])`);
}

function metricsFromRows(rows) {
  const counts = Object.fromEntries(Object.keys(ANALYTIC_METRICS).map((key) => [key, 0]));
  rows.forEach((row) => {
    const action = row.action_type;
    Object.entries(ANALYTIC_METRICS).forEach(([metric, actions]) => {
      if (actions.includes(action)) counts[metric] += Number(row.value) || 0;
    });
  });
  return counts;
}

function storeBucketSql(alias = 'audit_logs') {
  return `
    CASE
      WHEN ${alias}.actor_store_id_snapshot IS NOT NULL THEN ${alias}.actor_store_id_snapshot::text
      WHEN ${alias}.actor_organization_snapshot IN ('headquarters','operations_center') THEN '__headquarters__'
      ELSE '__unassigned__'
    END`;
}

function storeBucketNameSql(alias = 'audit_logs') {
  return `
    CASE
      WHEN ${alias}.actor_store_id_snapshot IS NOT NULL THEN COALESCE(stores.name, 'Store ' || ${alias}.actor_store_id_snapshot::text)
      WHEN ${alias}.actor_organization_snapshot IN ('headquarters','operations_center') THEN 'headquarters'
      ELSE 'unassigned'
    END`;
}

async function getAnalyticsOverview(user, filters = {}) {
  const range = analyticsRange(filters);
  const where = [];
  const params = [];
  addActionWhere(where, params, 'effectiveOperations');
  addActorScopeWhere(where, params, user, 'audit_logs', { mine: filters.mine });
  addAnalyticsDateWhere(where, params, range);
  const result = await db.query(
    `SELECT action_type, count(*)::integer AS value, max(occurred_at) AS last_at
     FROM audit_logs
     WHERE ${where.join(' AND ')}
     GROUP BY action_type`,
    params
  );
  const metrics = metricsFromRows(result.rows);
  const lastOperationAt = result.rows.reduce((latest, row) => {
    if (!row.last_at) return latest;
    return !latest || new Date(row.last_at) > new Date(latest) ? row.last_at : latest;
  }, null);
  return { range, metrics, lastOperationAt };
}

async function getAnalyticsStores(user, filters = {}) {
  const range = analyticsRange(filters);
  const where = [];
  const params = [];
  addActionWhere(where, params, 'effectiveOperations');
  addActorScopeWhere(where, params, user, 'audit_logs');
  addAnalyticsDateWhere(where, params, range);
  const result = await db.query(
    `SELECT
       ${storeBucketSql()} AS bucket,
       ${storeBucketNameSql()} AS name,
       audit_logs.action_type,
       count(*)::integer AS value,
       max(audit_logs.occurred_at) AS last_at
     FROM audit_logs
     LEFT JOIN stores ON stores.id = audit_logs.actor_store_id_snapshot
     WHERE ${where.join(' AND ')}
     GROUP BY 1, 2, 3
     ORDER BY name ASC`,
    params
  );
  const byBucket = new Map();
  result.rows.forEach((row) => {
    if (!byBucket.has(row.bucket)) {
      const storeId = /^\d+$/.test(String(row.bucket)) ? Number(row.bucket) : null;
      const bucketType = storeId ? 'store' : String(row.bucket).replace(/^__|__$/g, '');
      byBucket.set(row.bucket, { bucket: row.bucket, bucketType, storeId, name: row.name, metrics: {}, lastOperationAt: null });
    }
    const item = byBucket.get(row.bucket);
    item.metrics = metricsFromRows(result.rows.filter((candidate) => candidate.bucket === row.bucket));
    item.lastOperationAt = !item.lastOperationAt || new Date(row.last_at) > new Date(item.lastOperationAt) ? row.last_at : item.lastOperationAt;
  });
  const rows = Array.from(byBucket.values());
  return { range, stores: rows, rows };
}

async function getAnalyticsStaff(user, filters = {}) {
  const range = analyticsRange(filters);
  const where = [];
  const params = [];
  addActionWhere(where, params, 'effectiveOperations');
  addActorScopeWhere(where, params, user, 'audit_logs', { detail: true, mine: filters.mine });
  if (filters.storeId) {
    params.push(Number(filters.storeId));
    where.push(`audit_logs.actor_store_id_snapshot = $${params.length}`);
  }
  addAnalyticsDateWhere(where, params, range);
  const result = await db.query(
    `SELECT
       COALESCE(audit_logs.actor_account_id, 0)::integer AS account_id,
       COALESCE(audit_logs.actor_name_snapshot, 'unknown') AS name,
       audit_logs.actor_role_snapshot AS role,
       audit_logs.actor_store_id_snapshot AS store_id,
       audit_logs.action_type,
       count(*)::integer AS value,
       max(audit_logs.occurred_at) AS last_at
     FROM audit_logs
     WHERE ${where.join(' AND ')}
     GROUP BY account_id, name, role, store_id, audit_logs.action_type
     ORDER BY name ASC`,
    params
  );
  const byStaff = new Map();
  result.rows.forEach((row) => {
    const key = String(row.account_id);
    if (!byStaff.has(key)) byStaff.set(key, {
      accountId: row.account_id || null,
      name: row.name,
      role: row.role,
      storeId: row.store_id,
      metrics: {},
      lastOperationAt: null
    });
    const item = byStaff.get(key);
    item.metrics = metricsFromRows(result.rows.filter((candidate) => String(candidate.account_id) === key));
    item.lastOperationAt = !item.lastOperationAt || new Date(row.last_at) > new Date(item.lastOperationAt) ? row.last_at : item.lastOperationAt;
  });
  const rows = Array.from(byStaff.values());
  return { range, staff: rows, rows };
}

async function getAnalyticsTrends(user, filters = {}) {
  const range = analyticsRange(filters);
  const where = [];
  const params = [];
  addActionWhere(where, params, 'effectiveOperations');
  addActorScopeWhere(where, params, user, 'audit_logs');
  addAnalyticsDateWhere(where, params, range);
  const result = await db.query(
    `WITH days AS (
       SELECT generate_series($${params.length + 1}::date, $${params.length + 2}::date, INTERVAL '1 day')::date AS day
     ),
     ops AS (
       SELECT audit_logs.occurred_at::date AS day, audit_logs.action_type, count(*)::integer AS value
       FROM audit_logs
       WHERE ${where.join(' AND ')}
       GROUP BY audit_logs.occurred_at::date, audit_logs.action_type
     )
     SELECT to_char(days.day, 'YYYY-MM-DD') AS date, ops.action_type, COALESCE(ops.value, 0)::integer AS value
     FROM days
     LEFT JOIN ops ON ops.day = days.day
     ORDER BY days.day ASC`,
    params.concat([range.startDate, range.endDate])
  );
  const byDate = new Map();
  result.rows.forEach((row) => {
    if (!byDate.has(row.date)) byDate.set(row.date, { date: row.date, metrics: Object.fromEntries(Object.keys(ANALYTIC_METRICS).map((key) => [key, 0])) });
    if (!row.action_type) return;
    Object.entries(ANALYTIC_METRICS).forEach(([metric, actions]) => {
      if (actions.includes(row.action_type)) byDate.get(row.date).metrics[metric] += Number(row.value) || 0;
    });
  });
  return { range, trends: Array.from(byDate.values()) };
}

function sanitizeRecordForRole(user, row) {
  const role = accessControl.canonicalRole(user && user.role);
  const base = {
    id: row.id,
    actionType: row.action_type,
    resourceType: row.resource_type || row.entity_type,
    resourceId: row.resource_id_text || row.resource_id_text_v2,
    occurredAt: row.occurred_at
  };
  if (role === 'store_manager' && row.actor_store_id_snapshot && Number(row.actor_store_id_snapshot) !== Number(user.storeId)) {
    return base;
  }
  if (role === 'store_staff' && Number(row.actor_account_id) !== Number(user.id)) return base;
  return Object.assign(base, {
    actorAccountId: row.actor_account_id,
    actorName: row.actor_name_snapshot,
    actorRole: row.actor_role_snapshot,
    actorStoreId: row.actor_store_id_snapshot,
    summary: row.after_summary || row.before_summary
  });
}

async function getAnalyticsRecords(user, filters = {}) {
  const range = analyticsRange(filters);
  const metric = filters.metric || 'effectiveOperations';
  const pageSize = Math.min(Math.max(Number(filters.pageSize) || 20, 1), 100);
  const page = Math.max(Number(filters.page) || 1, 1);
  const offset = (page - 1) * pageSize;
  const where = [];
  const params = [];
  addActorScopeWhere(where, params, user, 'audit_logs', { detail: true, mine: filters.mine });
  addActionWhere(where, params, metric);
  addAnalyticsDateWhere(where, params, range);
  if (filters.storeId) {
    const role = accessControl.canonicalRole(user && user.role);
    if (role === 'store_manager' && Number(filters.storeId) !== Number(user.storeId)) {
      return { range, page, pageSize, total: 0, rows: [], privacy: 'aggregate_only' };
    }
    params.push(Number(filters.storeId));
    where.push(`audit_logs.actor_store_id_snapshot = $${params.length}`);
  }
  if (filters.accountId) {
    params.push(Number(filters.accountId));
    where.push(`audit_logs.actor_account_id = $${params.length}`);
  }
  const count = await db.query(`SELECT count(*)::integer AS total FROM audit_logs WHERE ${where.join(' AND ')}`, params);
  const rows = await db.query(
    `SELECT *
     FROM audit_logs
     WHERE ${where.join(' AND ')}
     ORDER BY occurred_at DESC
     LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    params.concat([pageSize, offset])
  );
  return {
    range,
    page,
    pageSize,
    total: count.rows[0] ? Number(count.rows[0].total) : 0,
    rows: rows.rows.map((row) => sanitizeRecordForRole(user, row))
  };
}

async function getAnalytics(user, filters = {}, view = 'overview') {
  if (!accessControl.isBackstageRole(user)) {
    const error = new Error('Permission denied');
    error.status = 403;
    throw error;
  }
  if (view === 'stores') return getAnalyticsStores(user, filters);
  if (view === 'staff') return getAnalyticsStaff(user, filters);
  if (view === 'trends') return getAnalyticsTrends(user, filters);
  if (view === 'records' || view === 'store-drilldown' || view === 'staff-drilldown') return getAnalyticsRecords(user, filters);
  if (view === 'my') {
    const [overview, records] = await Promise.all([
      getAnalyticsOverview(user, Object.assign({}, filters, { mine: true })),
      getAnalyticsRecords(user, Object.assign({}, filters, { mine: true }))
    ]);
    return Object.assign({ overview, records }, overview);
  }
  const [overview, stores, staff, trends] = await Promise.all([
    getAnalyticsOverview(user, filters),
    getAnalyticsStores(user, filters),
    getAnalyticsStaff(user, filters),
    getAnalyticsTrends(user, filters)
  ]);
  return Object.assign({}, overview, { stores: stores.stores, staff: staff.staff, trends: trends.trends });
}

module.exports = {
  createDispatch,
  getAnalytics,
  getDashboard,
  getMiniprogramData,
  portrait,
  listAuditLogs,
  listAuditLogsForExport,
  writeAuditExport,
  listDispatches
};
