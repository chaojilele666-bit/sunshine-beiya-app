const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');
const fs=require('fs');
const path=require('path');

async function exercise(){
  const db=require('../db');
  const {overview,change,receipt}=require('../repositories/operations');
  const demandFollowUps=require('../repositories/demandFollowUpRepository');
  const one=async(sql,...p)=>(await db.query(sql,p)).rows[0].id;
  const east=await one("INSERT INTO stores(name) VALUES('东城店') RETURNING id");
  const west=await one("INSERT INTO stores(name) VALUES('西城店') RETURNING id");
  const hash=await require('bcryptjs').hash(process.env.OPS_FIXTURE_PASSWORD||randomUUID(),5);
  let n=0;
  async function user(role,name,storeId,permissions=['demands','orders','ayis','todos']){
    const phone='1390000000'+(++n);
    const profile=await one('INSERT INTO backstage_accounts(name,role,store_id,permissions,phone) VALUES($1,$2,$3,$4,$5) RETURNING id',name,role,storeId,permissions,phone);
    const id=await one("INSERT INTO user_accounts(username,role,phone,password_hash,related_profile_type,related_profile_id) VALUES($1,$2,$3,$4,'backstage_accounts',$5) RETURNING id",name,role,phone,hash,String(profile));
    return {id,role,username:name,storeId,permissions,hasBackstageProfile:true};
  }
  const admin=await user('boss','总部管理',null),
    manager=await user('store_manager','李店长',east,['dashboard','stores','accounts','demands','ayis','orders','appointments']),
    a=await user('store_staff','林老师',east,['demands','orders','ayis','todos','dashboard','appointments']),
    b=await user('store_staff','周老师',east),
    c=await user('store_staff','张老师',west), tech=await user('operator','技术支持',null,['serviceModules']);
  // 角色边界：店长可读改本店，但不能新建/删除门店；无 stores 权限的运营不能读门店。
  const accessControl=require('../accessControl');
  assert.equal(accessControl.canAccessRecord(manager,'stores',{id:east}),true);
  assert.equal(accessControl.canAccessRecord(manager,'stores',{id:west}),false);
  assert.equal(accessControl.canAccessRecord(tech,'stores',{id:east}),false);
  assert.equal(accessControl.canAccessResource(manager,'stores','GET').ok,true);
  assert.equal(accessControl.canAccessResource(manager,'stores','PUT').ok,true);
  assert.equal(accessControl.canAccessResource(manager,'stores','POST').ok,false);
  assert.equal(accessControl.canAccessResource(manager,'stores','DELETE').ok,false);
  assert.equal(accessControl.canAccessResource(manager,'serviceModules','GET').ok,false);
  const scopedOperator={id:9999,role:'operator',permissions:['stores'],organizationType:'backstage',storeId:null,storeScopeIds:[east],hasBackstageProfile:true};
  assert.equal(accessControl.canAccessRecord(scopedOperator,'stores',{id:east}),true);
  assert.equal(accessControl.canAccessRecord(scopedOperator,'stores',{id:west}),false);
  assert.equal(accessControl.canAccessResource(scopedOperator,'stores','POST').ok,false);
  assert.equal(accessControl.canAccessResource(scopedOperator,'stores','DELETE').ok,false);
  const demand=(name,service,store)=>one("INSERT INTO demands(customer_name,phone,service_type,current_store_id) VALUES($1,'00000000000',$2,$3) RETURNING id",name,service,store);
  const resources=require('../repositories/resourceRepository');
  const main=await resources.create('demands',{customerName:'刘女士',phone:'13909995550',serviceType:'育儿嫂'},admin);
  const id=main.id;
  assert.ok((await overview(tech)).limited);
  await assert.rejects(change(c,'claim',{id}),{status:403});
  const assign={id,target:manager.id,key:randomUUID()};
  await Promise.all([change(admin,'assign',assign),change(admin,'assign',assign)]);
  await assert.rejects(change(manager,'assign',{id,target:c.id}),{status:403});
  await change(manager,'assign',{id,target:a.id});
  await assert.rejects(require('../repositories/demandMatchRepository').listBackstageMatches(id,c),{status:403});
  await assert.doesNotReject(require('../repositories/demandMatchRepository').listBackstageMatches(id,manager));
  // 验收修复：店长可查看本店跟进，同店其他老师仍不可越权。
  await demandFollowUps.createFollowUp(id,{method:'phone',result:'经理确认需求'},manager);
  assert.equal((await demandFollowUps.listFollowUps(id,manager)).items.length,1);
  await assert.rejects(demandFollowUps.createFollowUp(id,{method:'phone',result:'越权'},b),{status:403});
  const ayi=await one("INSERT INTO ayis(name,phone,store_id,status) VALUES('陈阿姨','00000000000',$1,'已认证') RETURNING id",west);
  await change(a,'call',{id,ayi});
  assert.equal((await db.query('SELECT store_id FROM ayis WHERE id=$1',[ayi])).rows[0].store_id,west);
  await db.query("UPDATE ayis SET service_type='育儿嫂',visible=true WHERE id=$1",[ayi]);
  const availability=require('../repositories/ayiAvailabilityRepository');
  await availability.updateAvailability(ayi,{serviceStatus:'available',serviceWeekdays:[1,2,3,4,5,6,7],serviceTimeSlots:['day']},admin);
  const recommendation=await require('../repositories/demandMatchRepository').createBackstageMatch(id,{ayiId:ayi},a,a);
  assert(recommendation.id);
  const interview=await resources.create('appointments',{customerName:'刘女士',demandId:id,ayiId:ayi,
    interviewMethod:'视频',currentOwnerAccountId:a.id},a);
  assert.equal(interview.demandId,id);
  const time=new Date().toISOString();
  const sign={id,time,amount:'8600.50',contract:'YG-2026-001',service:'育儿嫂',target:b.id,key:randomUUID()};
  await assert.rejects(change(a,'sign',sign),{status:403});
  await Promise.all([change(manager,'sign',sign),change(manager,'sign',sign)]);
  await assert.rejects(change(admin,'sign',sign),{status:409});
  const pay={id,time,amount:'2600',key:randomUUID(),image:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/aKYAAAAASUVORK5CYII='};
  await Promise.all([change(b,'pay',pay),change(b,'pay',pay)]);
  await assert.rejects(change(b,'pay',{...pay,amount:'2601'}),{status:409});
  await assert.rejects(change(b,'pay',{...pay,key:randomUUID(),amount:'6000.51'}),{status:409});
  const summary=await overview(b);
  const deal=summary.deals[0];
  assert.equal(summary.stats['累计'].staff[0].实收额,260000);
  assert.equal((await db.query('SELECT pay_status FROM orders WHERE id=$1',[deal.order_id])).rows[0].pay_status,'部分收款');
  const other=(await overview(a)).rows.find(r=>r.id===id);
  assert.equal(other.status,'已成交');
  assert.ok(!(await overview(b)).rows.find(r=>r.id===id).editable);
  assert.equal(deal.closer_id,b.id);
  assert.equal(deal.actor_id,manager.id);
  assert.equal((await overview(c)).deals.length,0);
  assert((await overview(a)).stats['累计'].staff.every(r=>r.id===a.id));
  assert.equal((await overview(a)).stats['累计'].stores.length,0);
  assert(!(await overview(a)).events.some(e=>e.kind==='签单'||e.kind==='收款'));
  const pid=deal.payments[0].id;
  await assert.rejects(receipt(a,pid),{status:403});
  await assert.rejects(receipt(c,pid),{status:403});
  assert.equal((await receipt(b,pid)).image,pay.image);
  const second=await demand('杨女士','住家保姆',east);
  const claims=await Promise.allSettled([a,b].map(u=>change(u,'claim',{id:second})));
  assert.equal(claims.filter(r=>r.status==='fulfilled').length,1);
  await db.query("UPDATE demands SET next_follow_up_at=now()-interval '1 hour' WHERE id=$1",[second]);
  for(const [name,service] of [['许先生','老人陪护'],['孙女士','家庭保洁'],['王女士','月嫂'],['李女士','小时工']])await demand(name,service,east);
  await change(admin,'assign',{id:await demand('何先生','小时工',null),target:c.id});
  assert.ok((await overview(manager)).events.length>=5);
  const server=require('../server');
  const auth=require('../repositories/authRepository');
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  try {
    const base='http://127.0.0.1:'+server.address().port+'/api/';
    const token=async u=>(await db.transaction(client=>auth.issueSession(client,u.id,{method:'test'}))).token;
    const [teacher,leader,head,technical]=await Promise.all([a,manager,admin,tech].map(token));
    const get=(route,session)=>fetch(base+route,{headers:{authorization:'Bearer '+session}});
    for(const route of ['dashboard','analytics','analytics/staff','analytics/stores','auth/staff-accounts']) {
      assert.equal((await get(route,teacher)).status,403,route);
    }
    assert.equal((await get('analytics/my',teacher)).status,200);
    assert.equal((await get('ayis/'+ayi+'/availability',teacher)).status,403);
    assert.equal((await get('dashboard',head)).status,200);
    const updateFields=async (route,fields)=>fetch(base+route,{method:'PUT',
      headers:{authorization:'Bearer '+head,'content-type':'application/json'},body:JSON.stringify(fields)});
    const outcome=await updateFields('demands/'+id,{source:'小红书',lostReason:'暂缓'});
    assert.equal(outcome.status,200);
    assert.equal((await outcome.json()).lostReason,'暂缓');
    const workerState=await updateFields('ayis/'+ayi,{businessStatus:'待岗'});
    assert.equal(workerState.status,200);
    const workerRow=await workerState.json();
    assert.equal(workerRow.businessStatus,'待岗');
    assert.equal(workerRow.status,'已认证');
    const stateHistory=await (await get('ayis/'+ayi+'/status-history',head)).json();
    assert(stateHistory.history.some(row=>row.changeType==='业务状态' && row.changedByName && row.createdAt));
    const report=await get('analytics/stores',leader);
    assert.equal(report.status,200);
    const branch=await report.json();
    assert(branch.stores.length);
    assert(branch.stores.every(row=>row.storeId===east));
    assert.equal((await get('analytics/staff',technical)).status,403);
    const book=await fetch(base+'appointments',{method:'POST',headers:{authorization:'Bearer '+teacher,'content-type':'application/json'},
      body:JSON.stringify({customerName:'面试客户',currentStoreId:west,currentOwnerAccountId:b.id})});
    assert.equal(book.status,201);
    const booked=await book.json();
    assert.equal(booked.currentStoreId,east);
    assert.equal(booked.currentOwnerAccountId,a.id);
    assert((await (await get('appointments',teacher)).json()).some(row=>row.id===booked.id));
    const send=(route,session,body,method='POST')=>fetch(base+route,{method,
      headers:{authorization:'Bearer '+session,'content-type':'application/json'},body:JSON.stringify(body)});
    const root='auth/staff-accounts';
    const input={name:'待审批老师',phone:'13909990001',role:'store_staff',store_id:east,
      account_status:'active',permissions:['demands','ayis']};
    assert.equal((await send(root,teacher,input)).status,403);
    assert.equal((await send(root,leader,{...input,store_id:west})).status,403);
    assert.equal((await send(root,leader,{...input,role:'store_manager'})).status,403);
    const created=await send(root,leader,input);
    assert.equal(created.status,201);
    const {account}=await created.json();
    assert.equal(account.approval.state,'pending');
    assert.equal(account.account_status,'disabled');
    const item=root+'/'+account.id;
    const loginAs=phone=>send('auth/login','',{identifier:phone,password:account.temporary_password});
    assert.equal((await loginAs(input.phone)).status,403);
    assert.equal((await send(item+'/approve',leader,{})).status,403);
    assert.equal((await send(item+'/unlock',leader,{})).status,403);
    assert.equal((await send(item+'/reset-password',head,{})).status,403);
    assert.equal((await send(item,leader,{account_status:'active'},'PUT')).status,403);
    assert.equal((await send('accounts/'+account.backstage_profile_id,leader,{status:'active'},'PUT')).status,403);
    assert.equal((await send(item+'/reject',head,{reason:' '})).status,400);
    const rejected=await send(item+'/reject',head,{reason:'请更正手机号'});
    assert.equal(rejected.status,200);
    assert.equal((await rejected.json()).account.approval.reason,'请更正手机号');
    assert.equal((await loginAs(input.phone)).status,403);
    const corrected='13909990002';
    const resubmitted=await send(item+'/resubmit',leader,{...input,name:'已更正老师',phone:corrected});
    assert.equal(resubmitted.status,200);
    assert.equal((await resubmitted.json()).account.approval.state,'pending');
    assert.equal((await loginAs(corrected)).status,403);
    const decisions=await Promise.all([send(item+'/approve',head,{}),send(item+'/approve',head,{})]);
    assert.deepEqual(decisions.map(x=>x.status).sort(),[200,409]);
    assert.equal((await loginAs(corrected)).status,200);
    const history=await db.query('SELECT state,requested_by,decided_by,reason FROM staff_account_approvals WHERE account_id=$1 ORDER BY id',[account.id]);
    assert.deepEqual(history.rows.map(r=>r.state),['rejected','approved']);
    assert(history.rows.every(r=>r.requested_by===manager.id && r.decided_by===admin.id));
    for(const session of [leader,head]) {
      const messages=await (await get('notifications',session)).json();
      assert(messages.items.some(n=>n.title==='员工账号审批通过'));
      assert(messages.items.some(n=>n.title==='员工账号申请已驳回'));
    }
    const direct=await send(root,head,{...input,name:'总部直接创建',phone:'13909990003'});
    assert.equal(direct.status,201);
    const directlyCreated=(await direct.json()).account;
    assert.equal(directlyCreated.approval,null);
    assert.equal(directlyCreated.account_status,'active');
    const lockedOrder=await send('orders/'+deal.order_id,head,{price:'1',payStatus:'已收齐'},'PUT');
    assert.equal(lockedOrder.status,409);
    await assert.rejects(db.query("UPDATE orders SET pay_status='已收齐' WHERE id=$1",[deal.order_id]),
      {constraint:'ops_signed_order_financial_lock'});
    const adjust=await send('operations/adjustments/request',leader,{id,kind:'refund',amount:'100',reason:'验收退款',key:randomUUID()});
    assert.equal(adjust.status,200);
    const {id:adjustmentId}=await adjust.json();
    assert.equal((await send('operations/adjustments/approve',leader,{id,adjustmentId,reason:'自行审核'})).status,403);
    const review={id,adjustmentId,reason:'审核验收',key:randomUUID()};
    assert.equal((await send('operations/adjustments/approve',head,review)).status,200);
    assert.equal((await send('operations/adjustments/approve',head,review)).status,200);
    assert.equal((await db.query('SELECT sum(amount) AS amount FROM ops_financial_adjustments WHERE demand_id=$1 AND state=$2',[id,'approved'])).rows[0].amount,'100.00');
    assert.equal((await db.query('SELECT sum(amount) AS amount FROM ops_payments WHERE demand_id=$1',[id])).rows[0].amount,'2600.00');
    const aftercare='operations/aftercare/'+id;
    assert.equal((await get(aftercare,teacher)).status,403);
    const firstCase=await send(aftercare,head,{ayiId:ayi,kind:'complaint',description:'验收投诉',key:randomUUID()});
    assert.equal(firstCase.status,200);
    const {id:caseId}=await firstCase.json();
    const result={caseId,result:'已联系客户',key:randomUUID()};
    assert.equal((await send(aftercare,leader,result)).status,200);
    assert.equal((await send(aftercare,leader,result)).status,200);
    assert.equal((await (await get(aftercare,leader)).json()).items[0].history.length,1);
    const daily=await (await get('operations/daily?period=today',leader)).json();
    assert.equal(daily.rows.find(r=>r.metric==='received').value,'2600.00');
    assert.equal(daily.rows.find(r=>r.metric==='refund').value,'100.00');
    const reversal=await send('operations/adjustments/request',leader,{id,kind:'reversal',amount:'50',reason:'验收冲减',key:randomUUID()});
    assert.equal(reversal.status,200);
    assert.equal((await send('operations/adjustments/approve',head,{id,adjustmentId:(await reversal.json()).id,reason:'通过'})).status,200);
    const adjustedDaily=(await (await get('operations/daily?period=today',leader)).json()).rows;
    const amountOf=metric=>Number(adjustedDaily.find(r=>r.metric===metric).value);
    assert.equal(amountOf('received')-amountOf('refund')-amountOf('reversal'),2450);
    const mineDaily=await (await get('operations/daily?period=today',teacher)).json();
    assert(!mineDaily.rows.some(r=>r.metric==='received'));
    assert.equal((await get('operations/daily?period=custom&start=2026-02-30&end=2026-03-01',head)).status,400);
    // Exercise one teacher referral through the same ledger as the headquarters workbench.
    await db.query("INSERT INTO registration_branches(branch,store_id) VALUES('测试店',$1)",[east]);
    const advisor = await one(`INSERT INTO registration_profiles
      (source_id,kind,branch,private_phone,details,photos,reviewed,authorized,listed,account_id)
      SELECT $1,'teacher','测试店',phone,'{"display":"测试顾问"}',ARRAY['fixture'],true,true,true,id
      FROM backstage_accounts WHERE id=(SELECT related_profile_id::int FROM user_accounts WHERE id=$2)
      RETURNING id`,randomUUID(),a.id);
    const outside = await token(c);
    assert.equal((await (await get('teachers',outside)).json()).rows.length,0);
    assert.equal((await (await get('teachers',teacher)).json()).rows[0].id,advisor);
    assert.equal((await send('teachers/'+advisor,leader,{action:'approve',revision:1},'PUT')).status,403);
    assert.equal((await send('teachers/'+advisor,outside,{action:'save',revision:1},'PUT')).status,403);
    const clientId = await one("INSERT INTO user_accounts(username,password_hash,role) VALUES($1,$2,'customer') RETURNING id",randomUUID(),hash);
    const buyer = await token({id:clientId});
    const inquiry = {teacherId:advisor,customerName:'测试',phone:'13900000881',address:'东城区',
      serviceType:'育儿嫂',startTime:'下周',requestKey:randomUUID()};
    const submitted = await send('miniprogram/demands',buyer,inquiry);
    assert.equal(submitted.status,201);
    const lead = (await submitted.json()).demandId;
    assert.equal((await (await send('miniprogram/demands',buyer,inquiry)).json()).demandId,lead);
    assert.equal((await overview(admin)).rows.find(row=>row.id===lead).preferred_teacher,'测试顾问');
    assert.equal((await db.query(`SELECT count(*)::int AS total FROM notifications WHERE entity_id=$1
      AND message_type='new_demand' AND recipient_role<>'boss'`,[lead])).rows[0].total,0);
    assert.equal((await db.query(`SELECT count(*)::int AS total FROM notifications WHERE entity_id=$1
      AND message_type='new_demand' AND recipient_user_id=$2`,[lead,admin.id])).rows[0].total,1);
    await change(admin,'assign',{id:lead,target:manager.id});
    await assert.rejects(change(manager,'assign',{id:lead,target:a.id}),{status:403});
    await change(admin,'assign',{id:lead,target:a.id});
    await demandFollowUps.createFollowUp(lead,{method:'phone',result:'已确认需求'},a);
    const match = await require('../repositories/demandMatchRepository').createBackstageMatch(lead,{ayiId:ayi},a,a);
    assert.ok(match.id);
    const historyPath='ayis/'+ayi+'/recommendations';
    const related=(await (await get(historyPath,head)).json()).matches;
    assert.ok(related.some(r=>Number(r.demandId)===Number(lead)));
    assert.deepEqual(Object.keys(related[0]).sort(),['createdAt','demandId','status']);
    assert.equal((await get(historyPath,technical)).status,403);
    assert.equal((await get(historyPath,teacher)).status,403);
    assert.equal((await get(historyPath,leader)).status,403);
    const meeting = await resources.create('appointments',{customerName:'测试',demandId:lead,ayiId:ayi,
      interviewMethod:'视频',currentOwnerAccountId:a.id},a);
    assert.equal(meeting.demandId,lead);
    const signed = {...sign,id:lead,contract:randomUUID(),key:randomUUID(),target:a.id,amount:'123.45'};
    await change(manager,'sign',signed);
    const payment = {...pay,id:lead,key:randomUUID(),amount:signed.amount};
    await Promise.all([change(a,'pay',payment),change(a,'pay',payment)]);
    const closed = await overview(admin);
    const performance = closed.stats['累计'].staff.find(row=>row.id===a.id);
    assert.equal(performance.成交额,12345);
    assert.equal(performance.实收额,12345);
    assert.equal(closed.deals.find(row=>row.demand_id===lead).payments.length,1);
    assert.equal((await overview(c)).rows.some(row=>row.id===lead),false);
    const pendingLeader = await user('store_manager','店长审批测试',east,[]);
    await db.query("UPDATE user_accounts SET status='disabled' WHERE id=$1",[pendingLeader.id]);
    await db.query(`UPDATE backstage_accounts SET account_status='disabled',status='disabled'
      WHERE id::text=(SELECT related_profile_id FROM user_accounts WHERE id=$1)`,[pendingLeader.id]);
    await db.query('INSERT INTO staff_account_approvals(account_id,requested_by,store_id) VALUES($1,$1,$2)',[pendingLeader.id,east]);
    const decision = root+'/'+pendingLeader.id+'/reject';
    const reason = {reason:'验收资料不完整'};
    assert.equal((await send(decision,head,reason)).status,409);
    await db.query(`INSERT INTO registration_profiles(source_id,branch,kind,private_phone,account_id,details,photos)
      SELECT $1,'测试店','manager',phone,related_profile_id::int,'{}','{}'
      FROM user_accounts WHERE id=$2`,[randomUUID(),pendingLeader.id]);
    assert.equal((await send(decision,leader,reason)).status,403);
    assert.equal((await send(decision,head,reason)).status,200);
    assert.equal((await send(decision,head,reason)).status,409);
    const customer=await one("INSERT INTO customers(name,phone,current_store_id,current_owner_account_id) VALUES('验收客户','13909994444',$1,$2) RETURNING id",east,a.id);
    const duplicate=await send('operations/phone-check',teacher,{resource:'demands',phone:'+86 139-0999-4444'});
    assert.deepEqual(await duplicate.json(),{exists:true});
    const westTeacher=await token(c);
    assert.equal((await send('demands',westTeacher,{customerName:'重复',phone:'0086 13909994444'})).status,409);
    const ownedAyi=await one("INSERT INTO ayis(name,phone,store_id,current_owner_account_id) VALUES('验收阿姨','13909994445',$1,$2) RETURNING id",east,a.id);
    const owned=await demand('需交接客户','保洁',east);
    await db.query("UPDATE demands SET assigned_operator_id=$2,next_follow_up_at=now()-interval '1 hour' WHERE id=$1",[owned,a.id]);
    const notifications=require('../repositories/notificationRepository');
    await notifications.sendOverdueFollowUpReminders(0);
    await notifications.sendOverdueFollowUpReminders(0);
    assert.equal((await db.query("SELECT count(*)::int AS count FROM notifications WHERE message_type='follow_up_overdue' AND entity_id=$1",[String(owned)])).rows[0].count,1);
    assert.equal((await send('operations/handoff',leader,{from:a.id,to:c.id,reason:'跨店交接'})).status,409);
    const handoff={from:a.id,to:b.id,reason:'离职验收',key:randomUUID()};
    assert.equal((await send('operations/handoff',leader,handoff)).status,200);
    assert.equal((await send('operations/handoff',leader,handoff)).status,200);
    assert.equal((await get('auth/me',teacher)).status,401);
    assert.equal((await get('operations/overview',teacher)).status,401);
    const events=await db.query("SELECT previous_id,target_id FROM ops_events WHERE demand_id=$1 AND kind='离职交接'",[owned]);
    assert.deepEqual(events.rows,[{previous_id:a.id,target_id:b.id}]);
    const original=await db.query('SELECT closer_id FROM ops_deals WHERE demand_id=$1',[lead]);
    assert.equal(original.rows[0].closer_id,a.id);
    assert.equal((await db.query('SELECT assigned_operator_id FROM demands WHERE id=$1',[owned])).rows[0].assigned_operator_id,b.id);
    assert.equal((await db.query('SELECT current_owner_account_id FROM ayis WHERE id=$1',[ownedAyi])).rows[0].current_owner_account_id,b.id);
    assert.equal((await db.query('SELECT current_owner_account_id FROM customers WHERE id=$1',[customer])).rows[0].current_owner_account_id,b.id);
    assert.equal((await db.query('SELECT closer_id FROM ops_deals WHERE demand_id=$1',[id])).rows[0].closer_id,b.id);
  } finally {
    await new Promise(r=>server.close(r));
  }
}
const endpoint=process.env.MINI_TEST_DATABASE_URL;
test('V021 scoped operations in disposable database',{skip:!endpoint},async()=>{
  const url=new URL(endpoint);
  assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname)&&!url.search);
  assert.notEqual(process.env.NODE_ENV,'production');
  const root=new Client({connectionString:url.href});
  const name='ops_test_'+randomUUID().replaceAll('-','');
  await root.connect();
  try {
    await root.query('CREATE DATABASE '+name);
    url.pathname='/'+name;
    process.env.DATABASE_URL=url.href;
    const db=require('../db');
    try{
      const dir=path.resolve(__dirname,'../../database/init');
      for(const file of fs.readdirSync(dir).filter(f=>/^V.*\.sql$/.test(f)).sort())await db.query(fs.readFileSync(path.join(dir,file),'utf8'));
      await exercise();
    }finally{await db.closePool();}
  }finally{await root.query('DROP DATABASE IF EXISTS '+name);await root.end();}
});
test('payments and contracts use separate months in Beijing',()=>{
  const {summarize}=require('../repositories/operations');
  const stats=summarize({team:true,events:[],follows:[],activities:[],deals:[{
    signed_at:'2026-11-30T15:59:00Z',closer_id:3,store_id:7,amount:'25.15',
    payments:[{amount:'10.12',paid_at:'2026-11-30T16:01:00Z'},{amount:'15.03',paid_at:'2026-11-30T16:02:00Z'}]
  }]},'2026-12-01T01:00:00Z');
  assert.equal(stats['本月'].staff[0].实收额,2515);
  assert.equal(stats['本月'].staff[0].成交额,undefined);
  assert.equal(stats['累计'].stores[0].签单,1);
});
module.exports=exercise;
