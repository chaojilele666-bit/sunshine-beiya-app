const db = require('../db');
const notifications = require('./notificationRepository');
const { writeAudit } = require('./resourceRepository');

const OPEN_JOB_STATUSES = ['待处理', '已联系', '匹配中', '待跟进', '待匹配', '已推荐', '顾问待联系'];
const CERTIFIED_STATUSES = ['已认证', 'approved'];
const DISTRICT = /(东城|西城|朝阳|海淀|丰台|石景山|门头沟|房山|通州|顺义|昌平|大兴|怀柔|平谷|密云|延庆)区/;

// Free-text fields may contain a phone number, e-mail address or street address by mistake.
function publicJobText(value) {
  if (!value) return '';
  if (/[@＠]|电话|微信|小区|单元|号楼|栋|门牌|街道|村|路口|胡同|(?:路|街|巷)\s*\d/.test(value)
      || /[0-9]{11}/.test(value.normalize('NFKC').replace(/\D/g, ''))) return '请咨询顾问';
  return value;
}

function jobArea(city, address) {
  const match = DISTRICT.exec(`${city || ''} ${address || ''}`);
  if (match) return `北京${match[0]}`;
  return /^北京(市)?$/.test(city) ? '北京' : '区域请咨询顾问';
}

class MiniError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function requireRole(user, role) {
  if (!user) throw new MiniError('请先登录', 401);
  if (user.role !== role) throw new MiniError(role === 'ayi' ? '请使用阿姨账号' : '请使用客户账号', 403);
}

function text(value, label, limit, required = false) {
  if (value == null && !required) return '';
  if (typeof value !== 'string' || (required && !value.trim()) || value.trim().length > limit || value.includes('\0')) {
    throw new MiniError(`请检查${label}，最多${limit}字`);
  }
  return value.trim();
}

function integer(value, label, minimum = 1, maximum = 2147483647) {
  if (!['string', 'number'].includes(typeof value) || !/^\d+$/.test(String(value)) ||
      Number(value) < minimum || Number(value) > maximum) throw new MiniError(`请检查${label}`);
  return Number(value);
}

function contactPhone(body) {
  const phone = text(body.phone, '手机号', 11, true);
  if (!/^1[3-9]\d{9}$/.test(phone)) throw new MiniError('请填写正确的11位手机号');
  return phone;
}

function contact(body) {
  return {
    customerName: text(body.customerName, '联系人', 80, true),
    phone: contactPhone(body),
    address: text(body.address, '服务地址', 300, true),
    note: text(body.note, '备注', 1000)
  };
}

function demandInput(user, body) {
  requireRole(user, 'customer');
  return {
    ...contact(body),
    serviceType: text(body.serviceType, '服务类型', 80, true),
    startTime: text(body.startTime, '上户时间', 120, true),
    city: text(body.city, '所在城市', 80),
    budget: text(body.budget, '预算', 120),
    familyInfo: text(body.familyInfo, '家庭情况', 1000)
  };
}

const PROFILE_COLUMNS = `id, name, phone, age, hometown, experience, skills, intro, status, salary,
  service_type AS "serviceType", live_type AS "liveType", available_time AS "availableTime"`;
const BOOKING_COLUMNS = `id, ayi_id AS "ayiId", ayi_name AS "ayiName", service_type AS "role",
  customer_name AS name, phone, date, address, status, created_at AS "createdAt"`;
const APPLICATION_COLUMNS = `id, demand_id AS "demandId", service_type AS "serviceType",
  start_time AS "startTime", budget, status, created_at AS "createdAt"`;

async function auditAndNotify(client, user, resource, row, messageType, title, update = false) {
  const actor = { id: user.id, role: user.role, name: `mini-${user.role}` };
  await writeAudit(client, update ? 'update' : 'create', resource, row.id, null,
    { id: row.id, status: row.status }, actor);
  await notifications.notifyBackstage(client, {
    messageType, title, summary: `${title}，请在后台处理。`, entityType: resource, entityId: row.id,
    pagePath: '/pages/messages/messages', dedupeKey: `${resource}:${row.id}:${messageType}`
  });
}

async function createAppointment(user, body) {
  requireRole(user, 'customer');
  const ayiId = integer(body.ayiId, '阿姨编号');
  const { customerName, phone, address, note } = contact(body);
  const date = text(body.date, '面试时间', 120, true);
  return db.transaction(async (client) => {
    const { rows: [ayi] } = await client.query(
      'SELECT id, name, service_type FROM ayis WHERE id=$1 AND visible AND status=ANY($2::text[]) FOR SHARE',
      [ayiId, CERTIFIED_STATUSES]
    );
    if (!ayi) throw new MiniError('这位阿姨暂不可预约', 409);
    const { rows: [row] } = await client.query(
      `INSERT INTO appointments (ayi_id, ayi_name, service_type, customer_name, phone, date, address,
         note, status, created_by_account_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'待安排',$9)
       RETURNING ${BOOKING_COLUMNS}`,
      [ayi.id, ayi.name, ayi.service_type, customerName, phone, date, address, note, user.id]
    );
    await auditAndNotify(client, user, 'appointments', row, 'new_appointment', '收到新的客户预约');
    await notifications.createNotification(client, {
      recipientUserId: user.id, recipientRole: user.role, messageType: 'appointment_submitted',
      title: '预约已提交', summary: '顾问将联系您确认面试时间。', entityType: 'appointments',
      entityId: row.id, pagePath: '/pages/mine/mine', channels: ['in_app']
    });
    return row;
  });
}

async function saveProfile(user, body) {
  requireRole(user, 'ayi');
  const name = text(body.name, '姓名', 80, true);
  const phone = contactPhone(body);
  const age = integer(body.age, '年龄', 1, 120);
  const experience = integer(body.experience, '工作年限', 0, age);
  const skills = text(Array.isArray(body.skills) ? body.skills.join('、') : body.skills, '技能', 300)
    .split(/[,，、\n]/).map((s) => s.trim()).filter(Boolean);
  const values = [
    name, phone, age, experience, skills, text(body.serviceType, '服务类型', 80, true),
    text(body.liveType, '住家方式', 40), text(body.hometown, '籍贯', 120),
    text(body.salary, '期望薪资', 120), text(body.availableTime, '上户时间', 120),
    text(body.intro, '个人介绍', 1000), user.id
  ];
  return db.transaction(async (client) => {
    const { rows: [account] } = await client.query(
      "SELECT * FROM user_accounts WHERE id=$1 AND role='ayi' AND status='active' FOR UPDATE", [user.id]
    );
    if (!account) throw new MiniError('请重新登录', 401);
    if (account.phone_verified_at && account.phone !== phone) throw new MiniError('请填写已授权的手机号');
    if (account.related_profile_type && account.related_profile_type !== 'ayis') throw new MiniError('请联系顾问核对账号', 409);
    const id = account.related_profile_id;
    const result = id
      ? await client.query(
        `UPDATE ayis SET name=$1, phone=$2, age=$3, experience=$4, skills=$5, service_type=$6,
           live_type=$7, hometown=$8, salary=$9, available_time=$10, intro=$11, updated_by_account_id=$12,
           status='待审核' WHERE id=$13 AND status <> '已下架' RETURNING ${PROFILE_COLUMNS}`,
        [...values, integer(id, '档案编号')])
      : await client.query(
        `INSERT INTO ayis(name,phone,age,experience,skills,service_type,live_type,hometown,salary,
           available_time,intro,created_by_account_id,source,status)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'小程序','待审核') RETURNING ${PROFILE_COLUMNS}`, values);
    const row = result.rows[0];
    if (!row) throw new MiniError('请联系顾问核对档案', 409);
    if (!id) await client.query(
      "UPDATE user_accounts SET related_profile_type='ayis', related_profile_id=$1 WHERE id=$2",
      [String(row.id), user.id]
    );
    await auditAndNotify(client, user, 'ayis', row, 'ayi_review_pending', '阿姨资料待审核', Boolean(id));
    return row;
  });
}

const CERT_COLUMNS = { idCard: 'id_card_image', healthCert: 'health_cert_image', skillCert: 'skill_cert_image' };

function certificateImage(value) {
  if (typeof value !== 'string' || value.length > 1398104 ||
      value.length % 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw new MiniError('请上传不超过1MB的图片');
  const bytes = Buffer.from(value, 'base64');
  if (bytes.length < 32 || bytes.length > 1024 * 1024) throw new MiniError('请检查图片大小');
  const png = bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && bytes.subarray(12, 16).toString() === 'IHDR';
  const jpg = bytes.subarray(0, 3).toString('hex') === 'ffd8ff' && bytes.subarray(-2).toString('hex') === 'ffd9';
  if (!png && !jpg) throw new MiniError('请使用 JPG 或 PNG 图片');
  return `data:image/${png ? 'png' : 'jpeg'};base64,${value}`;
}

async function saveCertificates(user, body) {
  requireRole(user, 'ayi');
  if (process.env.MINI_CERT_UPLOAD_ENABLED !== 'true') throw new MiniError('请联系门店核验证件', 403);
  if (user.relatedProfileType !== 'ayis' || !user.relatedProfileId) throw new MiniError('请先完善个人资料', 409);
  const keys = Object.keys(body);
  if (!keys.length || !keys.every((key) => Object.hasOwn(CERT_COLUMNS, key))) throw new MiniError('请选择证件类型');
  const changes = keys.map((key, i) => `${CERT_COLUMNS[key]}=$${i + 1}`);
  const images = keys.map((key) => certificateImage(body[key]));
  return db.transaction(async (client) => {
    const { rows: [row] } = await client.query(
      `UPDATE ayis SET ${changes.join(', ')}, status='待审核', updated_by_account_id=$${keys.length + 1}
       WHERE id=$${keys.length + 2} AND status <> '已下架' RETURNING id, status`,
      [...images, user.id, integer(user.relatedProfileId, '档案编号')]);
    if (!row) throw new MiniError('请联系顾问核对档案', 409);
    await auditAndNotify(client, user, 'ayis', row, 'ayi_documents_pending', '阿姨证件待审核', true);
    return { ...row, received: keys };
  });
}

async function applyToJob(user, body) {
  requireRole(user, 'ayi');
  const demandId = integer(body.demandId, '工作编号');
  return db.transaction(async (client) => {
    const { rows: [profile] } = await client.query(
      `SELECT a.name, a.phone, a.status FROM ayis a JOIN user_accounts u
         ON u.related_profile_type='ayis' AND u.related_profile_id=a.id::text
       WHERE u.id=$1 AND u.role='ayi' AND u.status='active' FOR SHARE OF a`, [user.id]
    );
    if (!profile) throw new MiniError('请先完善阿姨资料', 409);
    if (profile.status === '已下架') throw new MiniError('请联系顾问核对档案', 403);
    const { rows: [job] } = await client.query(
      'SELECT * FROM demands WHERE id=$1 AND status=ANY($2::text[]) FOR SHARE', [demandId, OPEN_JOB_STATUSES]
    );
    if (!job) throw new MiniError('该工作已停止接单', 409);
    const { rows: [row] } = await client.query(
      `INSERT INTO applications(applicant_account_id,ayi_name,ayi_phone,demand_id,service_type,
          customer_address,start_time,budget,status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'已申请') ON CONFLICT DO NOTHING RETURNING ${APPLICATION_COLUMNS}`,
      [user.id, profile.name, profile.phone, job.id, publicJobText(job.service_type),
        jobArea(job.city, job.address), publicJobText(job.start_time), publicJobText(job.budget)]
    );
    if (!row) throw new MiniError('您已申请过该工作', 409);
    await auditAndNotify(client, user, 'applications', row, 'new_application', '收到新的接单申请');
    await notifications.createNotification(client, {
      recipientUserId: user.id, recipientRole: user.role, messageType: 'application_submitted',
      title: '申请已提交', summary: '请等待顾问联系。', entityType: 'applications', entityId: row.id,
      pagePath: '/pages/my-applications/my-applications', channels: ['in_app']
    });
    return { ...row, customerAddress: jobArea(job.city, job.address) };
  });
}

async function mine(user) {
  if (!user || !['customer', 'ayi'].includes(user.role)) throw new MiniError('请登录小程序账号', user ? 403 : 401);
  if (user.role === 'customer') {
    const { rows: demands } = await db.query(
      `SELECT id, customer_name AS "customerName", phone, service_type AS "serviceType", city, address,
         start_time AS "startTime", budget, family_info AS "familyInfo", status, created_at AS "createdAt"
       FROM demands WHERE created_by_account_id=$1 ORDER BY created_at DESC, id DESC LIMIT 100`, [user.id]);
    const { rows: appointments } = await db.query(
      `SELECT ${BOOKING_COLUMNS} FROM appointments WHERE created_by_account_id=$1
       ORDER BY created_at DESC, id DESC LIMIT 100`, [user.id]);
    return { demands, appointments };
  }
  const { rows: [profile] } = user.relatedProfileType === 'ayis' && user.relatedProfileId
    ? await db.query(`SELECT ${PROFILE_COLUMNS} FROM ayis WHERE id=$1`, [user.relatedProfileId])
    : { rows: [] };
  const { rows: applications } = await db.query(
    `SELECT ${APPLICATION_COLUMNS}, customer_address FROM applications WHERE applicant_account_id=$1
     ORDER BY created_at DESC, id DESC LIMIT 100`, [user.id]);
  return {
    certUploadEnabled: process.env.MINI_CERT_UPLOAD_ENABLED === 'true',
    profile: profile || null,
    applications: applications.map(({ customer_address: area, ...row }) => ({ ...row, customerAddress: jobArea(area, area) }))
  };
}

module.exports = {
  MiniError, OPEN_JOB_STATUSES, CERTIFIED_STATUSES, jobArea, publicJobText, demandInput, createAppointment, saveProfile, saveCertificates, applyToJob, mine
};
