const db = require('../db');
const acl = require('../accessControl');
const can = (u, key) => acl.canAccessModule(u, key).ok;
const boss = u => acl.canonicalRole(u.role) === 'boss';
const manager = u => u.role === 'store_manager';
const leads = u => boss(u) || manager(u);
const finance = u => can(u, 'orders') && can(u, 'demands');
const scope = u => acl.dataScope(u).type === 'all' ? null : acl.dataScope(u).storeIds;
const within = (u, store) => scope(u) === null || scope(u).includes(store);
function check(ok, message = '无权执行此操作', status = 403) {
  if (!ok) throw Object.assign(new Error(message), { status, safe: true });
}
function validate(ok, message) { check(ok, message, 400); }
const closed = ['已成交','已关闭','已取消','已签单'];
async function staff(user, client = db) {
  const { rows } = await client.query(`SELECT u.id,u.role,coalesce(b.name,u.username,'账号 '||u.id) AS name,
    b.store_id,b.permissions,b.id AS profile,b.organization_type,
    ARRAY(SELECT store_id FROM account_store_scopes WHERE account_id=u.id) scopes
    FROM user_accounts u LEFT JOIN backstage_accounts b ON u.related_profile_type='backstage_accounts'
      AND u.related_profile_id=b.id::text
    WHERE u.status='active' AND u.role IN ('management','boss','operator','store_manager','store_staff')
      AND (b.id IS NULL OR (b.account_status='active' AND b.status NOT IN ('停用','禁用','disabled','locked')))
      AND ($1::int[] IS NULL OR b.store_id=ANY($1) OR u.id=$2) ORDER BY name,u.id`,[scope(user),user.id]);
  return rows.filter(r => {
    if (!leads(user) && r.id !== user.id) return false;
    if (manager(user) && r.id !== user.id && r.role !== 'store_staff') return false;
    const target = {role:r.role,permissions:r.permissions,storeId:r.store_id,storeScopeIds:r.scopes,
      organizationType:r.organization_type,hasBackstageProfile:!!r.profile};
    return can(target,'demands') && (r.store_id || scope(target) === null);
  }).map(({id,name,role,store_id})=>({id,name,role,store_id}));
}
async function overview(user) {
  check(acl.isBackstageRole(user));
  if (!can(user,'demands')) return { limited:true };
  const args = [scope(user),leads(user),user.id];
  const query = async (sql, values=args) => (await db.query(sql,values)).rows;
  const rows = await query(`SELECT d.id,CASE WHEN $2 OR d.assigned_operator_id=$3 THEN d.customer_name ELSE left(d.customer_name,1)||'**' END customer_name,d.service_type,d.created_at,d.status,
    d.assigned_operator_id owner,d.current_store_id store_id,
    i.display_name AS preferred_teacher,i.branch AS source_branch,
    CASE WHEN $2 OR d.assigned_operator_id=$3 THEN d.next_follow_up_at END due,

    coalesce(b.name,'账号 '||u.id) owner_name,
    CASE WHEN $2 OR d.assigned_operator_id=$3 THEN d.phone ELSE '尾号 '||right(d.phone,4) END phone,
    ($2 OR d.assigned_operator_id=$3) editable
    FROM demands d LEFT JOIN teacher_intents i ON i.demand_id=d.id
    LEFT JOIN user_accounts u ON u.id=d.assigned_operator_id
    LEFT JOIN backstage_accounts b ON u.related_profile_type='backstage_accounts' AND u.related_profile_id=b.id::text
    WHERE ($1::int[] IS NULL OR d.current_store_id=ANY($1))
      AND (i.id IS NULL OR $2 OR d.assigned_operator_id=$3)
      AND ($2 OR d.assigned_operator_id IS NULL OR d.assigned_operator_id=$3 OR $1::int[] IS NOT NULL) ORDER BY d.id DESC`);
  const ids = rows.filter(r=>r.editable).map(r=>r.id);
  const events = await query(`SELECT e.demand_id,e.kind,e.actor_id,e.target_id,e.store_id,e.source_id,
      e.ayi_id,e.happened_at,coalesce(actor_b.name,'账号 '||actor.id) actor,coalesce(t_b.name,'账号 '||t.id) target,coalesce(p_b.name,'账号 '||p.id) previous
    FROM ops_events e JOIN user_accounts actor ON actor.id=e.actor_id
    LEFT JOIN user_accounts t ON t.id=e.target_id LEFT JOIN user_accounts p ON p.id=e.previous_id
    LEFT JOIN backstage_accounts actor_b ON actor.related_profile_type='backstage_accounts' AND actor.related_profile_id=actor_b.id::text
    LEFT JOIN backstage_accounts t_b ON t.related_profile_type='backstage_accounts' AND t.related_profile_id=t_b.id::text
    LEFT JOIN backstage_accounts p_b ON p.related_profile_type='backstage_accounts' AND p.related_profile_id=p_b.id::text
    WHERE (e.demand_id=ANY($1::int[]) OR ($5 AND e.store_id=ANY($2)))
    AND ($2::int[] IS NULL OR e.store_id=ANY($2))
    AND (e.kind NOT IN ('签单','收款') OR ($3 AND ($6 OR EXISTS (
      SELECT 1 FROM ops_deals o WHERE o.demand_id=e.demand_id AND o.closer_id=$7))))
    AND ($4 OR e.kind<>'跨店调用') ORDER BY e.id DESC`,
    [ids,scope(user),finance(user),can(user,'ayis'),manager(user),leads(user),user.id]);
  const deals = finance(user) ? await query(`SELECT o.*,coalesce(b.name,'账号 '||u.id) closer,
    coalesce((SELECT json_agg(json_build_object('id',p.id,'amount',p.amount,'paid_at',p.paid_at,
      'proof',p.receipt IS NOT NULL,'actor',coalesce(ab.name,'账号 '||a.id)) ORDER BY p.id DESC)
      FROM ops_payments p JOIN user_accounts a ON a.id=p.actor_id LEFT JOIN backstage_accounts ab ON a.related_profile_id=ab.id::text AND a.related_profile_type='backstage_accounts' WHERE p.demand_id=o.demand_id),'[]') payments
    FROM ops_deals o JOIN user_accounts u ON u.id=o.closer_id LEFT JOIN backstage_accounts b ON u.related_profile_id=b.id::text AND u.related_profile_type='backstage_accounts' WHERE
    ($1::int[] IS NULL OR o.store_id=ANY($1)) AND ($2 OR o.closer_id=$3) ORDER BY o.signed_at DESC`) : [];
  const ayis = can(user,'ayis') ? await query(`SELECT id,name,store_id,service_type FROM ayis
    WHERE visible AND status IN ('已认证','approved') AND store_id IS NOT NULL ORDER BY name`,[]) : [];
  const stores = await query('SELECT id,name FROM stores ORDER BY id',[]);
  // 验收修复：跟进记录附带操作人姓名，避免前端只显示账号 ID。
  const follows = await query(`SELECT f.demand_id,f.operator_id,f.contacted_at,f.method,f.result,
      coalesce(f.actor_store_id_snapshot,f.source_store_id) store_id,
      coalesce(fb.name,fu.username,'账号 '||fu.id) operator_name
    FROM demand_follow_ups f JOIN user_accounts fu ON fu.id=f.operator_id
    LEFT JOIN backstage_accounts fb ON fu.related_profile_type='backstage_accounts' AND fu.related_profile_id=fb.id::text
    WHERE f.demand_id=ANY($1::int[]) AND ($2 OR f.operator_id=$3)
    AND ($4::int[] IS NULL OR coalesce(f.actor_store_id_snapshot,f.source_store_id)=ANY($4))`,[ids,leads(user),user.id,scope(user)]);
  const activities = await query(`SELECT created_by_account_id uid,created_at,source_store_id store_id,'开发' kind FROM demands
    WHERE ($1::int[] IS NULL OR source_store_id=ANY($1)) AND ($2 OR created_by_account_id=$3)
    AND EXISTS(SELECT 1 FROM user_accounts u WHERE u.id=demands.created_by_account_id AND u.role NOT IN ('customer','ayi'))
    UNION ALL SELECT created_by_account_id,created_at,source_store_id,'面试' FROM appointments
    WHERE ($1::int[] IS NULL OR source_store_id=ANY($1)) AND ($2 OR created_by_account_id=$3)
    AND interview_method IS NOT NULL AND $4 AND EXISTS(SELECT 1 FROM user_accounts u WHERE u.id=appointments.created_by_account_id AND u.role NOT IN ('customer','ayi'))`,
    [...args,can(user,'appointments')]);
  const inventory = can(user,'ayis') ? await query(`SELECT store_id,count(*)::int total FROM ayis
    WHERE $1::int[] IS NULL OR store_id=ANY($1) GROUP BY store_id`,[scope(user)]) : [];
  const payload={ rows, events, deals, stores, ayis, follows, inventory,staff:await staff(user), closed,
    team:leads(user), finance:finance(user), cross:can(user,'ayis'), uid:user.id, scope:scope(user) };
  payload.stats=summarize({...payload,activities});
  return payload;
}
// Aggregate by the date of each activity in Beijing. Currency stays in cents.
function summarize(data, now=Date.now()) {
  const local=t=>new Date(new Date(t).valueOf()+28800000).toISOString();
  const result={};
  for(const [label,len] of [['今日',10],['本月',7],['累计',0]]){
    const prefix=local(now).slice(0,len);
    const inside=t=>local(t).startsWith(prefix);
    const staff={},stores={};
    const add=(uid,sid,key,value=1)=>{
      if(!data.team && uid!==data.uid)return;
      for(const [target,id] of [[staff,uid],[stores,sid]]){
        const row=target[id]||(target[id]={id});
        row[key]=(row[key]||0)+value;
      }
    };
    for(const a of data.activities)if(inside(a.created_at))add(a.uid,a.store_id,a.kind);
    for(const e of data.events)if(inside(e.happened_at)){
      if(['分配','转派'].includes(e.kind))add(e.target_id,e.store_id,'获派');
      if(['分配','转派','领取','跨店调用'].includes(e.kind))add(e.actor_id,e.store_id,e.kind);
    }
    for(const f of data.follows)if(inside(f.contacted_at))add(f.operator_id,f.store_id,'跟进');
    for(const x of data.deals){
      if(inside(x.signed_at)){
        add(x.closer_id,x.store_id,'签单');
        add(x.closer_id,x.store_id,'成交额',Math.round(Number(x.amount)*100));
      }
      for(const p of x.payments)if(inside(p.paid_at))add(x.closer_id,x.store_id,'实收额',Math.round(Number(p.amount)*100));
    }
    const ranked=group=>Object.values(group).sort((a,b)=>(b.成交额||0)-(a.成交额||0));
    result[label]={staff:ranked(staff),stores:data.team?ranked(stores):[]};
  }
  return result;
}
function amount(p) {
  validate(/^\d{1,10}(\.\d{1,2})?$/.test(String(p.amount)) && Number(p.amount)>0,'金额须为正数，最多两位小数');
  return String(p.amount);
}
function when(p) {
  const t = Date.parse(p.time);
  validate(Number.isFinite(t) && t<=Date.now()+60000,'请选择有效的实际时间');
  return new Date(t);
}
function proof(data) {
  if (!data) return [null,null];
  const match = /^data:(image\/(?:png|jpeg));base64,([a-zA-Z0-9+/=]+)$/.exec(data);
  validate(match,'仅支持 PNG 或 JPG');
  const bytes = Buffer.from(match[2],'base64');
  const sig = match[1]==='image/png'?'89504e470d0a1a0a':'ffd8ff';
  validate(bytes.length<=3145728 && bytes.subarray(0,sig.length/2).toString('hex')===sig,'凭证格式错误或超过 3 MB');
  return [bytes,match[1]];
}
async function receipt(user,id) {
  check(acl.isBackstageRole(user) && finance(user));
  const {rows} = await db.query(`SELECT p.receipt,p.mime FROM ops_payments p JOIN ops_deals o USING(demand_id)
    WHERE p.id=$1 AND p.receipt IS NOT NULL AND ($2::int[] IS NULL OR o.store_id=ANY($2))
    AND ($3 OR o.closer_id=$4)`,[id,scope(user),leads(user),user.id]);
  check(rows.length);
  return {image:'data:'+rows[0].mime+';base64,'+rows[0].receipt.toString('base64')};
}
async function change(user,action,p) {
  check(acl.isBackstageRole(user) && can(user,'demands'));
  validate(Number.isSafeInteger(Number(p.id)) && Number(p.id)>0,'请选择客户需求');
  return db.transaction(async client=>{
    const one = async (sql,args) => (await client.query(sql,args)).rows[0];
    const d = await one('SELECT * FROM demands WHERE id=$1 FOR UPDATE',[p.id]);
    check(d && within(user,d.current_store_id));
    const owner=d.assigned_operator_id;
    if (action==='assign') check(leads(user));
    if (action==='call') check(can(user,'ayis') && (leads(user)||owner===user.id));
    if (action==='sign' || action==='pay') check(finance(user));
    const requests=require('./writeRequests');
    const {key,...input}=p;
    const request=await requests.reserve(client,user.id,'operations:'+action,key,input);
    if (request?.resultId) return {ok:true};
    if (action!=='pay' && p.expected!==undefined)
      check((Number(p.expected)||null)===owner,'负责人已变化，请刷新',409);
    let store=d.current_store_id, source=store, target=null, ayi=null, kind;
    if (action!=='pay') {
      check(!closed.includes(d.status) && !(await one('SELECT 1 FROM ops_deals WHERE demand_id=$1',[d.id])),'该需求已结束或已签单',409);
    }
    if (['assign','claim'].includes(action)) {
      const intent = await one('SELECT store_id FROM teacher_intents WHERE demand_id=$1',[d.id]);
      check(!intent || boss(user),'意向老师咨询由总部统一派单');
      if (intent && !owner) source = intent.store_id;
      if (action==='claim') check(!owner,'客户已被领取，请刷新',409);
      else check(leads(user));
      validate(action==='claim'||p.target===null||Number(p.target)>0,'请选择老师或店长');
      target=action==='claim'?user.id:Number(p.target)||null;
      check(target!==owner,'负责人未变化',409);
      if (target) {
        const person=(await staff(user,client)).find(r=>r.id===target);
        check(person);
        store=person.store_id || store;
      } else check(boss(user) && p.target===null);
      kind=action==='claim'?'领取':!target?'退回':owner?'转派':'分配';
      await client.query(`UPDATE demands SET assigned_operator_id=$2,current_owner_account_id=$2,
        assigned_at=CASE WHEN $2::int IS NULL THEN NULL ELSE now() END, assigned_by=$3,current_store_id=$4,
        updated_by_account_id=$5 WHERE id=$1`,[d.id,target,user.username||String(user.id),store,user.id]);
    } else if (action==='call') {
      check(can(user,'ayis') && (leads(user)||owner===user.id));
      const a=await one("SELECT store_id FROM ayis WHERE id=$1 AND visible AND status IN ('已认证','approved') FOR SHARE",[p.ayi]);
      validate(a && a.store_id && store && store!==a.store_id,'请选择其他门店已认证阿姨及有归属门店的需求');
      source=a.store_id; ayi=p.ayi; kind='跨店调用';
    } else if (action==='sign') {
      check(finance(user) && (leads(user)||owner===user.id));
      const closer=(await staff(user,client)).find(r=>r.id===Number(p.target));
      check(closer);
      target=closer.id;
      validate(!store || !closer.store_id || store===closer.store_id,'请先将客户转派至成交门店');
      store=closer.store_id || store;
      validate([p.contract,p.service].every(v=>typeof v==='string' && v.trim() && v.length<=80),'请填写合同号和服务项目');
      const order=await one(`INSERT INTO orders(order_no,customer_name,customer_phone,service_type,price,consultant,contract_status,pay_status)
        VALUES($1,$2,$3,$4,$5,$6,'已签单','未收款') RETURNING id`,
        [p.contract.trim(),d.customer_name,d.phone,p.service.trim(),amount(p),closer.name]);
      await client.query(`INSERT INTO ops_deals(demand_id,contract_no,service,closer_id,store_id,actor_id,signed_at,amount,order_id)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[d.id,p.contract.trim(),p.service.trim(),target,store,user.id,when(p),amount(p),order.id]);
      await client.query("UPDATE demands SET status='已成交',updated_by_account_id=$2,current_store_id=$3 WHERE id=$1",[d.id,user.id,store]);
      kind='签单';
    } else if (action==='pay') {
      const deal=await one('SELECT * FROM ops_deals WHERE demand_id=$1 FOR UPDATE',[d.id]);
      check(finance(user) && deal && within(user,deal.store_id) && (leads(user)||deal.closer_id===user.id));
      validate(/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(p.key),'请重新打开收款窗口');
      const paid=when(p);
      validate(paid>=deal.signed_at,'收款时间早于签单时间');
      const result=await client.query(`INSERT INTO ops_payments(demand_id,actor_id,request_id,paid_at,amount,receipt,mime)
        SELECT $1,$2,$3,$4,$5,$6,$7 WHERE $5::numeric+(SELECT coalesce(sum(amount),0) FROM ops_payments WHERE demand_id=$1)<=$8::numeric`,
        [d.id,user.id,p.key,paid,amount(p),...proof(p.image),deal.amount]);
      check(result.rowCount,'收款不能超过合同余额',409);
      await client.query(`UPDATE orders SET pay_status=CASE WHEN
        (SELECT sum(amount) FROM ops_payments WHERE demand_id=$1)=$2::numeric THEN '已收齐' ELSE '部分收款' END
        WHERE id=$3`,[d.id,deal.amount,deal.order_id]);
      kind='收款'; store=deal.store_id; target=deal.closer_id;
    } else validate(false,'操作无效');
    await client.query(`INSERT INTO ops_events(demand_id,kind,actor_id,target_id,previous_id,store_id,source_id,ayi_id)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[d.id,kind,user.id,target,owner,store,source,ayi]);
    await require('./resourceRepository').writeAudit(client,
      action==='assign'?(target?'assign_operator':'unassign_operator'):'ops_'+action,
      'demands',d.id,null,{kind,target,store,ayi},{...user,name:user.name||user.username});
    await requests.complete(client,request,d.id);
    return {ok:true};
  });
}
module.exports={overview,staff,change,receipt,summarize};
