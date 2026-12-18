const db = require('../db');
const acl = require('../accessControl');
const requests = require('./writeRequests');

function check(ok,message,status=403) {
  if (!ok) throw requests.requestError(message,status);
}
function isHead(user) { return acl.canonicalRole(user.role)==='boss'; }
function scope(user) {
  const value=acl.dataScope(user);
  return value.type==='all'?null:value.storeIds;
}
function id(value) {
  const number=Number(value);
  check(Number.isSafeInteger(number)&&number>0,'编号无效',400);
  return number;
}
function note(value) {
  const text=typeof value==='string'?value.trim():'';
  check(text.length>0&&text.length<=1000,'请填写 1–1000 字',400);
  return text;
}
async function dealFor(user, demandId, client) {
  check(acl.canAccessModule(user,'orders').ok && acl.canAccessModule(user,'demands').ok,'无权访问售后台账');
  const {rows:[deal]}=await client.query('SELECT * FROM ops_deals WHERE demand_id=$1',[id(demandId)]);
  const stores=scope(user);
  check(deal && (stores===null||stores.includes(deal.store_id)) &&
    (isHead(user)||user.role==='store_manager'||deal.closer_id===user.id),'无权查看该订单');
  return deal;
}
async function aftercare(user,demandId,body) {
  if (!body) {
    const deal=await dealFor(user,demandId,db);
    const {rows}=await db.query(
      `SELECT c.*,a.name AS ayi_name,COALESCE((SELECT json_agg(h ORDER BY h.id) FROM ops_aftercare_history h
       WHERE h.case_id=c.id),'[]') AS history FROM ops_aftercare c LEFT JOIN ayis a ON a.id=c.ayi_id
       WHERE c.demand_id=$1 AND ($2::int IS NULL OR c.teacher_id=$2) ORDER BY c.id DESC`,
      [deal.demand_id,isHead(user)||user.role==='store_manager'?null:user.id]);
    return {items:rows};
  }
  return db.transaction(async client=>{
    const deal=await dealFor(user,demandId,client);
    const reserved=await requests.reserve(client,user.id,'aftercare',body.key,{demandId,...body,key:undefined});
    if (reserved?.resultId) return {id:reserved.resultId};
    let row;
    if (body.caseId) {
      const {rows:[item]}=await client.query('SELECT * FROM ops_aftercare WHERE id=$1 AND demand_id=$2 FOR UPDATE',[id(body.caseId),deal.demand_id]);
      check(item && (isHead(user)||user.role==='store_manager'||item.teacher_id===user.id),'无权处理该售后');
      await client.query('INSERT INTO ops_aftercare_history(case_id,result,handled_by) VALUES($1,$2,$3)',[item.id,note(body.result),user.id]);
      row=item;
    } else {
      check(['complaint','replacement','followup'].includes(body.kind),'请选择售后类型',400);
      const ayiId=id(body.ayiId);
      const ayi=await require('./resourceRepository').findById('ayis',ayiId,client);
      check(acl.canAccessModule(user,'ayis').ok && acl.canAccessRecord(user,'ayis',ayi),'无权关联该阿姨');
      ({rows:[row]}=await client.query(
        `INSERT INTO ops_aftercare(order_id,demand_id,store_id,teacher_id,ayi_id,kind,description,created_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [deal.order_id,deal.demand_id,deal.store_id,deal.closer_id,ayiId,body.kind,note(body.description),user.id]));
    }
    await requests.complete(client,reserved,row.id);
    return {id:row.id};
  });
}

async function daily(user, filters) {
  check(acl.canAccessModule(user,'demands').ok,'无权查看经营日报');
  const period=filters.period||'today';
  check(['today','yesterday','week','month','custom'].includes(period),'日期范围无效',400);
  if(period==='custom') {
    const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'') && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().slice(0,10)===s;
    check(valid(filters.start)&&valid(filters.end)&&filters.start<=filters.end,'自定义日期无效',400);
  }
  const personal=isHead(user)||user.role==='store_manager'?null:user.id;
  const {rows}=await db.query(`
    WITH clock AS (SELECT (now() AT TIME ZONE 'Asia/Shanghai')::date AS today),
    bounds AS (SELECT CASE $3 WHEN 'custom' THEN $4::date WHEN 'yesterday' THEN today-1
      WHEN 'week' THEN date_trunc('week',today)::date WHEN 'month' THEN date_trunc('month',today)::date ELSE today END AS start,
      CASE $3 WHEN 'custom' THEN $5::date WHEN 'yesterday' THEN today-1 ELSE today END AS finish FROM clock),
    events AS (
      SELECT created_at t,created_by_account_id uid,source_store_id sid,'customers' metric,1::numeric v FROM customers
      UNION ALL SELECT created_at,created_by_account_id,source_store_id,'ayis',1 FROM ayis
      UNION ALL SELECT created_at,created_by_account_id,source_store_id,'demands',1 FROM demands
      UNION ALL SELECT contacted_at,operator_id,COALESCE(actor_store_id_snapshot,source_store_id),'followups',1 FROM demand_follow_ups
      UNION ALL SELECT created_at,created_by_account_id,source_store_id,'interviews',1 FROM appointments WHERE interview_method IS NOT NULL
      UNION ALL SELECT signed_at,closer_id,store_id,'deals',1 FROM ops_deals WHERE $6
      UNION ALL SELECT signed_at,closer_id,store_id,'sales',amount FROM ops_deals WHERE $6
      UNION ALL SELECT p.paid_at,d.closer_id,d.store_id,'received',p.amount FROM ops_payments p JOIN ops_deals d USING(demand_id) WHERE $6
      UNION ALL SELECT a.decided_at,d.closer_id,d.store_id,a.kind,a.amount FROM ops_financial_adjustments a JOIN ops_deals d USING(demand_id)
        WHERE a.state='approved' AND $6
    )
    SELECT to_char((t AT TIME ZONE 'Asia/Shanghai')::date,'YYYY-MM-DD') AS day,metric,sum(v) AS value
    FROM events CROSS JOIN bounds WHERE ($1::int[] IS NULL OR sid=ANY($1)) AND ($2::int IS NULL OR uid=$2)
      AND t >= (start::timestamp AT TIME ZONE 'Asia/Shanghai')
      AND t < ((finish+1)::timestamp AT TIME ZONE 'Asia/Shanghai')
    GROUP BY 1,2 ORDER BY 1 DESC,2`,[scope(user),personal,period,filters.start||null,filters.end||null,
      acl.canAccessModule(user,'orders').ok]);
  return {rows,finance:acl.canAccessModule(user,'orders').ok};
}
module.exports={aftercare,daily};
