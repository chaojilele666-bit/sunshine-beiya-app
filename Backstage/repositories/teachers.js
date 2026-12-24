const { randomUUID } = require('node:crypto');
const db = require('../db');
const { canonicalRole } = require('../accessControl');

function ensure(condition, message = '无权操作', status = 403) {
  if (!condition) throw Object.assign(new Error(message), {status, safe:true});
}

function permissions(user) {
  ensure(user, '请登录', 401);
  ensure(!user.mustChangePassword && (!user.accountStatus || user.accountStatus==='active'));
  const role = canonicalRole(user.role);
  const boss = role === 'boss';
  const staff = role === 'store_staff';
  ensure(boss || ((staff || role === 'store_manager') && user.storeId && user.backstageProfileId));
  return {boss,staff,scope:boss ? null : user.storeId, self:staff ? user.backstageProfileId : null};
}

const scoped = ` FROM registration_profiles p JOIN registration_branches b USING(branch)
  WHERE p.kind <> 'store' AND ($1::int IS NULL OR b.store_id=$1)
  AND ($2::int IS NULL OR p.account_id=$2)`;

async function list(user, client=db) {
  const {boss,staff,scope,self} = permissions(user);
  const {rows} = await client.query(`SELECT p.id,p.kind,p.revision,p.account_id,p.branch,p.reviewed,
    p.authorized,p.listed,p.details - 'phone' - 'workPhone' AS details,p.photos[1] AS photo
    ${scoped} ORDER BY p.branch,p.kind,p.id`,[scope,self]);
  const {rows:branches} = await client.query(
    'SELECT branch,store_id FROM registration_branches WHERE $1::int IS NULL OR store_id=$1 ORDER BY branch',[scope]);
  const accounts = boss ? (await client.query(`SELECT id,name,store_id,role FROM backstage_accounts
    WHERE role IN ('store_manager','store_staff') AND account_status='active'
    AND status NOT IN ('停用','禁用','disabled','locked') ORDER BY name`)).rows : [];
  const calls = boss ? (await client.query(`SELECT i.display_name,i.branch,i.created_at,i.customer_id
    FROM teacher_intents i WHERE demand_id IS NULL ORDER BY i.id DESC LIMIT 50`)).rows : [];
  return {rows,branches,accounts,boss,staff,calls};
}

function validatePhoto(src) {
  ensure(typeof src==='string' && src.length<6*1024*1024 &&
    /^data:image\/(jpeg|png);base64,[a-zA-Z0-9+/]+=*$/.test(src),'请选择 4MB 以内的 JPEG 或 PNG',400);
  const bytes = Buffer.from(src.split(',')[1],'base64');
  ensure(bytes.length<=4194304 && (src.startsWith('data:image/jpeg')
    ? bytes.toString('hex',0,3)==='ffd8ff' && bytes.toString('hex',bytes.length-2)==='ffd9'
    : bytes.toString('hex',0,8)==='89504e470d0a1a0a'),'照片格式错误',400);
}

async function save(client,user,id,body) {
  const {boss,staff,scope,self} = permissions(user);
  const {rows:[old]} = id ? await client.query(`SELECT p.* ${scoped} AND p.id=$3 FOR UPDATE OF p`,[scope,self,id]) : {rows:[]};
  ensure(id ? old : !staff);
  if (old) ensure(old.revision===body.revision,'资料已更新，请刷新',409);
  if (body.action !== 'save') {
    ensure(boss && old);
    const changes = {
      approve:'reviewed=true', reject:'reviewed=false,listed=false',
      authorize:'authorized=true', revoke:'authorized=false,listed=false',
      publish:'listed=true', hide:'listed=false'
    };
    ensure(Object.hasOwn(changes,body.action),'操作无效',400);
    if (body.action==='publish') ensure(old.reviewed && old.authorized && old.photos.length &&
      old.details.display?.trim(),'请先补齐照片和称呼、审核并确认授权',400);
    await client.query(`UPDATE registration_profiles SET ${changes[body.action]},revision=revision+1,
      editor=$2,edited_at=now() WHERE id=$1`,[id,user.id]);
    return {id};
  }
  const branch = staff ? old.branch : body.branch;
  const {rows:[store]} = await client.query('SELECT store_id FROM registration_branches WHERE branch=$1',[branch]);
  ensure(store && (!scope || store.store_id===Number(scope)));
  const details = {...old?.details,branch};
  for (const field of ['name','display','position','years','skills','area','intro']) {
    if (staff && ['name','position'].includes(field)) continue;
    const value = body.details?.[field];
    ensure(typeof value==='string' && value.length<=2000,'字段无效',400);
    details[field] = value.trim();
    if (field!=='name') ensure(!/1[3-9]\d{9}/.test(details[field].normalize('NFKC').replace(/\D/g,'')),
      '公开字段不能包含手机号',400);
  }
  ensure(details.name && details.position && details.display,'请填写姓名、称呼和岗位',400);
  const kind = details.position.includes('店长') ? 'manager' : 'teacher';
  ensure(boss || kind==='teacher' || old?.kind==='manager');
  const account = boss && Object.hasOwn(body,'accountId') ? (body.accountId || null) : old?.account_id || null;
  const phone = old?.private_phone || String(body.phone || '').trim();
  ensure(/^1[3-9]\d{9}$/.test(phone),'请输入有效手机号用于去重',400);
  if (account) {
    const match = await client.query(`SELECT id FROM backstage_accounts WHERE id=$1 AND store_id=$2
      AND (id=$6 OR (account_status='active' AND status NOT IN ('停用','禁用','disabled','locked')))
      AND role=$3 AND name=$4 AND phone=$5 FOR SHARE`,
      [account,store.store_id,kind==='manager'?'store_manager':'store_staff',details.name,phone,old?.account_id]);
    ensure(match.rowCount,'账号姓名、手机号、岗位或门店不匹配',400);
  }
  if (body.photo) validatePhoto(body.photo);
  const photos = body.photo ? [body.photo] : old?.photos || [];
  const args = [branch,kind,account,details,photos,user.id];
  const result = old ? await client.query(`UPDATE registration_profiles SET branch=$1,kind=$2,
    account_id=$3,details=$4,photos=$5,editor=$6,edited_at=now(),revision=revision+1,
    reviewed=false,authorized=false,listed=false WHERE id=$7 RETURNING id`,[...args,id])
    : await client.query(`INSERT INTO registration_profiles(branch,kind,account_id,details,photos,editor,
      edited_at,private_phone,source_id) VALUES($1,$2,$3,$4,$5,$6,now(),$7,$8) RETURNING id`,
      [...args,phone,randomUUID()]);
  return result.rows[0];
}

async function recordIntent(client,teacherId,customerId,demandId=null) {
  const {rows:[intent]} = await client.query(`INSERT INTO teacher_intents
    (teacher_id,store_id,customer_id,demand_id,display_name,branch)
    SELECT id,store_id,$2,$3,display_name,branch FROM published_teachers WHERE id=$1 RETURNING store_id`,
    [teacherId,customerId,demandId]);
  ensure(intent,'老师资料已下架，请重新选择',409);
  if (demandId) await client.query('UPDATE demands SET source_store_id=$1 WHERE id=$2',[intent.store_id,demandId]);
}

module.exports = {list,save,recordIntent,validatePhoto};
