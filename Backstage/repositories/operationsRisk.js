const db = require('../db');
const acl = require('../accessControl');
const requests = require('./writeRequests');

const can = (user, key) => acl.canAccessModule(user, key).ok;
const head = user => acl.canonicalRole(user.role) === 'boss';
function assert(ok, message, status = 403) {
  if (!ok) throw requests.requestError(message, status);
}
function identifier(value) {
  const id = Number(value);
  assert(Number.isSafeInteger(id) && id > 0, '记录编号无效', 400);
  return id;
}
function comment(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  assert(text.length > 0 && text.length <= 500, '请填写 1–500 字原因', 400);
  return text;
}

async function handoff(user, input) {
  assert(head(user) || (user.role === 'store_manager' && can(user, 'accounts')), '无权交接员工');
  const from = identifier(input.from);
  const to = identifier(input.to);
  assert(from !== to, '请选择另一位接收人', 400);
  const reason = comment(input.reason);
  return db.transaction(async client => {
    const { rows } = await client.query(
      `SELECT u.id,u.role,u.status,b.id profile_id,b.account_status,b.store_id,b.permissions,
       COALESCE((SELECT state FROM staff_account_approvals ap WHERE ap.account_id=u.id ORDER BY id DESC LIMIT 1),'approved') approval
       FROM user_accounts u JOIN backstage_accounts b ON u.related_profile_type='backstage_accounts'
       AND u.related_profile_id=b.id::text WHERE u.id=ANY($1::int[]) ORDER BY u.id FOR UPDATE OF u,b`, [[from,to]]);
    const source = rows.find(item=>item.id===from), target = rows.find(item=>item.id===to);
    assert(source?.role==='store_staff' && source.approval==='approved' && source.store_id &&
      (head(user) || Number(user.storeId)===source.store_id), '无权交接该员工');
    const reserved = await requests.reserve(client, user.id, 'staff_handoff', input.key, {from,to,reason});
    if (reserved?.resultId) return {ok:true};
    assert(target && ['store_staff','store_manager'].includes(target.role) && target.store_id===source.store_id &&
      target.status==='active' && target.account_status==='active' && target.approval==='approved',
      '接收人必须为本店已启用且已通过审批的老师或店长', 409);
    const permissions = { ...target, storeId: target.store_id, hasBackstageProfile: true };
    assert(can(permissions,'demands') && can(permissions,'ayis') && can(permissions,'todos'), '接收人须有客户、阿姨和待办权限', 409);
    // Any anomalous cross-store ownership must be resolved explicitly before disabling.
    const foreign = await client.query(
      `SELECT EXISTS (SELECT 1 FROM demands WHERE assigned_operator_id=$1 AND current_store_id IS DISTINCT FROM $2
                      AND status NOT IN ('已成交','已关闭','已取消','已签单'))
         OR EXISTS (SELECT 1 FROM customers WHERE current_owner_account_id=$1 AND current_store_id IS DISTINCT FROM $2)
         OR EXISTS (SELECT 1 FROM ayis WHERE current_owner_account_id=$1 AND store_id IS DISTINCT FROM $2) AS found`, [from,source.store_id]);
    assert(!foreign.rows[0].found, '存在跨店或未归属记录，请先由总部核对', 409);
    const demands = await client.query(
      `UPDATE demands SET assigned_operator_id=$2,current_owner_account_id=$2,assigned_at=now(),
       assigned_by=$4,updated_by_account_id=$5 WHERE assigned_operator_id=$1 AND current_store_id=$3
       AND status NOT IN ('已成交','已关闭','已取消','已签单') RETURNING id`, [from,to,source.store_id,user.username||String(user.id),user.id]);
    const customers = await client.query(
      'UPDATE customers SET current_owner_account_id=$2,updated_by_account_id=$4 WHERE current_owner_account_id=$1 AND current_store_id=$3 RETURNING id',
      [from,to,source.store_id,user.id]);
    const ayis = await client.query(
      'UPDATE ayis SET current_owner_account_id=$2,updated_by_account_id=$4 WHERE current_owner_account_id=$1 AND store_id=$3 RETURNING id',
      [from,to,source.store_id,user.id]);
    if (demands.rowCount) await client.query(
      `INSERT INTO ops_events(demand_id,kind,actor_id,target_id,previous_id,store_id)
       SELECT id,'离职交接',$2,$3,$4,$5 FROM unnest($1::int[]) AS ids(id)`,
      [demands.rows.map(item=>item.id),user.id,to,from,source.store_id]);
    await client.query("UPDATE user_accounts SET status='disabled',session_version=session_version+1 WHERE id=$1",[from]);
    await client.query("UPDATE backstage_accounts SET status='disabled',account_status='disabled',session_version=session_version+1,updated_by=$2 WHERE id=$1",
      [source.profile_id,user.id]);
    await client.query('UPDATE auth_sessions SET revoked_at=now() WHERE user_account_id=$1 AND revoked_at IS NULL',[from]);
    const counts = {demands:demands.rowCount,customers:customers.rowCount,ayis:ayis.rowCount};
    await require('./resourceRepository').writeAudit(client,'staff_handoff','accounts',from,null,{ to,reason,...counts },user);
    await requests.complete(client,reserved,from);
    return {ok:true,...counts};
  });
}

async function adjustment(user, action, input) {
  assert(can(user,'orders') && can(user,'demands'), '无权操作财务台账');
  if (action !== 'request') assert(head(user), '仅总部可审核财务调整');
  const demandId = identifier(input.id);
  const reason = comment(input.reason);
  return db.transaction(async client => {
    const { rows: [deal] } = await client.query('SELECT * FROM ops_deals WHERE demand_id=$1 FOR UPDATE',[demandId]);
    const scope = acl.dataScope(user);
    assert(deal && (scope.type==='all' || scope.storeIds.includes(deal.store_id)) &&
      (head(user) || user.role==='store_manager' || deal.closer_id===user.id),'无权操作该合同');
    const reserved = await requests.reserve(client,user.id,'financial_adjustment:'+action,input.key,
      {demandId,reason,kind:input.kind,amount:input.amount,adjustmentId:input.adjustmentId});
    if (reserved?.resultId) return {ok:true,id:reserved.resultId};
    let row;
    if (action==='request') {
      assert(['refund','reversal'].includes(input.kind),'请选择退款或冲减',400);
      const amount=String(input.amount ?? '');
      assert(/^\d{1,10}(?:\.\d{1,2})?$/.test(amount) && Number(amount)>0,'请输入有效金额',400);
      ({rows:[row]}=await client.query(
        `INSERT INTO ops_financial_adjustments(demand_id,kind,amount,reason,requested_by)
         VALUES($1,$2,$3,$4,$5) RETURNING *`,[demandId,input.kind,amount,reason,user.id]));
    } else {
      const {rows:[pending]}=await client.query(
        'SELECT * FROM ops_financial_adjustments WHERE id=$1 AND demand_id=$2 FOR UPDATE',
        [identifier(input.adjustmentId),demandId]);
      assert(pending?.state==='pending','申请已处理或不存在',409);
      if (action==='approve') {
        const {rows:[balance]}=await client.query(
          `SELECT $2::numeric <= COALESCE((SELECT sum(amount) FROM ops_payments WHERE demand_id=$1),0) -
           COALESCE((SELECT sum(amount) FROM ops_financial_adjustments WHERE demand_id=$1 AND state='approved'),0) AS enough`,
          [demandId,pending.amount]);
        assert(balance.enough,'调整金额超过可冲减的实收金额',409);
      }
      ({rows:[row]}=await client.query(
        `UPDATE ops_financial_adjustments SET state=$2,decided_by=$3,decided_at=now(),decision_reason=$4
         WHERE id=$1 RETURNING *`,[pending.id,action==='approve'?'approved':'rejected',user.id,reason]));
    }
    await require('./resourceRepository').writeAudit(client,'financial_adjustment_'+action,'ops_financial_adjustments',row.id,null,
      {demandId,kind:row.kind,amount:row.amount,state:row.state,reason},user);
    await requests.complete(client,reserved,row.id);
    return {ok:true,id:row.id};
  });
}

async function listAdjustments(user, id) {
  assert(can(user,'orders') && can(user,'demands'), '无权查看财务调整');
  const scope=acl.dataScope(user);
  const {rows:[deal]}=await db.query('SELECT store_id,closer_id FROM ops_deals WHERE demand_id=$1',[identifier(id)]);
  assert(deal && (scope.type==='all' || scope.storeIds.includes(deal.store_id)) &&
    (head(user) || user.role==='store_manager' || deal.closer_id===user.id),'无权查看该合同');
  const {rows}=await db.query(
    'SELECT id,kind,amount,reason,state,requested_at,decided_at,decision_reason FROM ops_financial_adjustments WHERE demand_id=$1 ORDER BY id DESC',[id]);
  return {items:rows,review:head(user)};
}

module.exports={handoff,adjustment,listAdjustments};
