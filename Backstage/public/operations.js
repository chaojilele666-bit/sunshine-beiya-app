// One in-flight mutation per dialog, including keyboard and requestSubmit() calls.
function guardDialogSubmit(handle) {
  let busy=false;
  return async event=>{
    event.preventDefault();
    if(busy)return;
    busy=true;
    try{return await handle(event);}
    finally{busy=false;}
  };
}

const workbench = (() => {
  const titles={home:'工作台',pool:'客户公池',mine:'我的客户',calls:'跨店调用',deals:'签单收款',scores:'业绩考核',logs:'业务操作记录',business:'业务', 'store-management':'门店管理'};
  titles.teachers = '老师管理';
  const groups=[
    ['工作台','M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z','home','todos'],
    ['客户管理','M16 21v-2a6 6 0 0 0-12 0v2 M14 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M18 4q5 3 0 6 M18 14q4 1 4 6','pool','mine','demands-list'],
    ['阿姨管理','M4 21V6h16v15z M9 6V3h6v3 M8 16q4-5 8 0 M14 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0','ayis','calls'],
    ['业务办理','M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h3','demands-interviews','applications','orders','dispatches','deals'],
    ['经营分析','M3 3v18h18 M8 16v-4 M13 16V6 M18 16V9','dashboard','scores','exports'],
    ['系统管理','M3 6h6m4 0h8 M3 17h11m4 0h3 M13 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M18 17a2 2 0 1 1-4 0 2 2 0 1 1 4 0','stores','accounts','company-services','logs','audit-logs']
  ];
  const icon=path=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const compact = () => ['store_manager', 'store_staff'].includes(currentUser?.role);
  const manager = () => currentUser?.role === 'store_manager';
  groups.push(['老师管理','M4 21v-3a8 8 0 0 1 16 0v3 M16 6a4 4 0 1 1-8 0 4 4 0 0 1 8 0','teachers']);
  const compactNav = [
    ['首页','home',0,['home']],
    ['客户','pool',1,['pool','mine','demands','demands-list','todos']],
    ['阿姨','ayis',2,['ayis','calls']],
    ['老师','teachers',groups.length-1,['teachers']],
    ['业务','business',3,['business','appointments','demands-interviews','deals','applications','logs']],
    ['门店管理','store-management',5,['store-management','stores','accounts']],
    ['我的','profile',4,['profile','scores','change-password']]
  ];
  const hubActions = {
    business: [['面试安排','demands-interviews','appointments'],['签单收款','deals','orders'],['接单申请','applications','applications'],['业务记录','logs','demands']],
    'store-management': [['本店员工','accounts','accounts'],['门店资料','stores','stores'],['本店业绩','scores','demands']]
  };
  function compactRouteAllowed(route) {
    if (route==='teachers') return ['boss','management','store_manager','store_staff'].includes(currentUser?.role);
    if (route === 'change-password' || route === 'home' || route === 'profile') return true;
    if (!compact()) return !Object.hasOwn(hubActions, route);
    const group = compactNav.find(([, , , routes]) => routes.includes(route));
    if (!group || (group[1] === 'store-management' && !manager())) return false;
    const allowed = getAllowedResources();
    const resource = routeToResourceMap[route];
    if (resource) return allowed.includes(resource);
    if (route === 'calls') return allowed.includes('demands') && allowed.includes('ayis');
    if (route === 'deals') return allowed.includes('demands') && allowed.includes('orders');
    if (Object.hasOwn(hubActions, route)) return hubActions[route].some(([,target])=>compactRouteAllowed(target));
    return allowed.includes('demands');
  }
  function updateCompactNav(route) {
    for (const link of document.querySelectorAll('.role-workbench-nav a')) {
      const group = compactNav.find((entry) => entry[1] === link.dataset.destination);
      if (group[3].includes(route)) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
    }
  }
  function installMenuSearch(nav) {
    let input=nav.querySelector('.menu-search');
    if(!input){
      input=document.createElement('input');
      input.type='search';
      input.className='menu-search';
      input.placeholder='查找功能';
      input.setAttribute('aria-label','查找已授权功能');
      nav.prepend(input);
      const notice=document.createElement('p');
      notice.className='menu-empty';
      notice.textContent='未找到相关功能';
      notice.hidden=true;
      input.after(notice);
      input.oninput=()=>{
        const query=input.value.trim().toLowerCase();
        let found=false;
        for(const group of nav.querySelectorAll('details')){
          const all=group.querySelector('summary').textContent.toLowerCase().includes(query);
          for(const item of group.querySelectorAll('.tab')){
            item.classList.toggle('search-miss',!all && !item.textContent.toLowerCase().includes(query));
          }
          const match=group.querySelector('.tab:not([hidden]):not(.search-miss)');
          group.classList.toggle('search-miss',!match);
          if(match && !group.hidden) found=true;
          if(query && group.dataset.beforeSearch===undefined) group.dataset.beforeSearch=String(group.open);
          if(query && match) group.open=true;
          if(!query && group.dataset.beforeSearch!==undefined){
            group.open=group.dataset.beforeSearch==='true' || !!group.querySelector('.active');
            delete group.dataset.beforeSearch;
          }
        }
        notice.hidden=found || !query;
      };
      input.onkeydown=e=>{
        if(e.key==='Enter') nav.querySelector('details:not([hidden]) .tab:not([hidden]):not(.search-miss)')?.click();
      };
    }
    input.value='';
    input.oninput();
  }
  function menu(allowed){
    const nav=document.querySelector('.tabs');
    const compactMode = compact() && !currentUser.mustChangePassword;
    document.body.classList.toggle('role-workbench', compactMode);
    let roleNav = nav.parentElement.querySelector('.role-workbench-nav');
    if (compactMode) {
      if (!roleNav) {
        roleNav = document.createElement('nav');
        roleNav.className = 'role-workbench-nav';
        roleNav.setAttribute('aria-label', '工作台导航');
        nav.after(roleNav);
      }
      roleNav.innerHTML = compactNav.filter(([, route]) => compactRouteAllowed(route))
        .map(([label, route, group]) => `<a href="#/${route}" data-destination="${route}">${icon(groups[group][1])}<span>${label}</span></a>`).join('');
      updateCompactNav(getRouteFromHash());
    } else roleNav?.remove();
    if(!nav.querySelector('details')){
      for(const [name,path,...routes] of groups){
        const group=document.createElement('details');
        group.open=['工作台','客户管理','业务办理'].includes(name);
        group.innerHTML=`<summary>${icon(path)}${name}</summary>`;
        for(const route of routes){
          const btn=nav.querySelector('[data-route="'+route+'"]')||document.createElement('button');
          btn.className='tab';
          btn.dataset.route=route;
          if(titles[route]) btn.textContent=route==='home'?'工作概览':titles[route];
          group.append(btn);
        }
        nav.append(group);
      }
    }
    // 冗余收敛：不在分组里的旧入口（客户需求中转页、重复预约记录页）直接隐藏。
    const groupedRoutes=new Set(groups.flatMap(([, , ...routes])=>routes));
    for(const btn of nav.querySelectorAll('.tab'))if(!groupedRoutes.has(btn.dataset.route))btn.hidden=true;
    for(const btn of nav.querySelectorAll('.tab')){
      const r=btn.dataset.route;
      if(r==='teachers'){btn.hidden=!compactRouteAllowed(r);continue;}
      if(titles[r]) btn.hidden=r!=='home'&&(!allowed.has('demands')||(r==='calls'&&!allowed.has('ayis'))||(r==='deals'&&!allowed.has('orders')));
      if(r==='profile'||(compactMode&&!compactRouteAllowed(r))) btn.hidden=true;
    }
    for(const group of nav.querySelectorAll('details')){
      group.hidden=!group.querySelector('.tab:not([hidden])');
      if(group.querySelector('.active'))group.open=true;
    }
    if(!compactMode) installMenuSearch(nav);
  }
  let data,route,dialog,epoch=0,period,filter,page,keyword;
  const h=x=>escapeHtml(String(x??''));
  const date=x=>x?new Date(new Date(x).getTime()+28800000).toISOString().slice(0,16).replace('T',' '):'—';
  const today=()=>date(Date.now()).slice(0,10);
  // 验收修复：金额统一保留两位小数，避免出现 8600.5 这类展示。
  const cash=x=>'¥'+Number(x).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const sum=a=>a.reduce((n,x)=>n+Math.round(Number(x.amount)*100),0)/100;
  const store=id=>h(data.stores.find(x=>x.id===id)?.name||'未分店');
  const person=id=>h(data.staff.find(x=>x.id===id)?.name||'账号 '+id);
  const btn=(label,action,id='',cls='')=>`<button type="button" class="${cls}" data-do="${action}" data-id="${id}">${label}</button>`;
  const empty=text=>`<div class="op-empty">${text}</div>`;
  // 视觉第一轮：支持给表格加列对齐类，金额类列可统一右对齐。
  const table=(head,rows,cls='')=>rows.length?`<div class="op-scroll"><table class="${cls}"><thead><tr>${head.split('|').map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`:empty('暂无符合条件的记录');
  const tr=(...cells)=>'<tr>'+cells.map(v=>'<td>'+v+'</td>').join('')+'</tr>';
  const card=(title,action,body)=>`<section class="op-card"><header><h3>${title}</h3>${action}</header>${body}</section>`;
  const active=r=>!data.closed.includes(r.status);
  const overdue=r=>active(r)&&r.due&&new Date(r.due)<=new Date();
  const eventTone={签单:'success',收款:'success',分配:'info',转派:'info',领取:'info',跟进:'warn',跨店调用:'violet',退回:'muted'};
  const client=r=>`<b>${h(r.customer_name)}</b><small>#${r.id} · ${h(r.service_type||'待确认服务')}</small>
    ${r.preferred_teacher ? `<small>意向 · ${h(r.source_branch)} / ${h(r.preferred_teacher)}</small>` : ''}`;
  const openRows=()=>data.rows.filter(active);
  // 视觉第一轮：每行只保留一个主操作，其余收进“更多”。
  function actionPlan(r,compact=false){
    let primary=null;
    const more=[];
    const owns=Boolean(r.owner)&&r.owner===data.uid;
    if(active(r)){
      if(r.editable&&owns)primary={label:'跟进',action:'follow'};
      else if(!r.owner&&!data.team)primary={label:'领取',action:'claim'};
      else if(data.team)primary={label:r.owner?'转派':'分配',action:'assign'};
      else if(!r.owner&&r.editable)primary={label:'领取',action:'claim'};
      if(!compact&&r.editable){
        if(r.owner){
          if(data.team&&owns)more.push(['转派','assign']);
          if(data.cross&&r.store_id)more.push(['调用','call']);
          if(data.finance)more.push(['签单','sign']);
        }else{
          more.push(['领取','claim']);
          if(data.cross&&r.store_id)more.push(['调用','call']);
          if(data.finance)more.push(['签单','sign']);
        }
      }
    }
    if (r.preferred_teacher && !['boss','management'].includes(currentUser.role)) {
      if (['assign','claim'].includes(primary?.action)) primary=null;
      for (let i=more.length-1;i>=0;i--) {
        if (['assign','claim'].includes(more[i][1])) more.splice(i,1);
      }
    }
    const link=r.editable?{label:'记录',action:'history'}:null;
    return {primary,more,link};
  }
  function actions(r,compact=false){
    const plan=actionPlan(r,compact);
    let out='';
    if(plan.primary)out+=btn(plan.primary.label,plan.primary.action,r.id,'solid');
    if(plan.link)out+=btn(plan.link.label,plan.link.action,r.id,'link');
    if(plan.more.length)out+=btn('更多','more',r.id,'more');
    return out||'—';
  }
  function moreActions(id){
    const r=data.rows.find(x=>x.id===id);
    if(!r)return;
    const plan=actionPlan(r,false);
    if(!plan.more.length)return;
    if(dialog?.open)dialog.close();
    const node=document.createElement('dialog');
    node.className='op op-actions';
    node.innerHTML=`<form><header><h3>更多操作 · #${id}</h3>${btn('关闭','close')}</header><p>${h(r.customer_name)}</p><div class="op-action-list">${plan.more.map(([label,action])=>btn(label,action,id)).join('')}</div></form>`;
    document.body.append(node);
    node.onclose=()=>{node.remove();if(dialog===node)dialog=null;};
    dialog=node;
    node.showModal();
  }
  function timeline(events){
    return events.length?events.map(e=>`<div class="op-line op-tone-${eventTone[e.kind]||'muted'}"><b>${h(e.actor)} · ${e.kind}</b>　需求 #${e.demand_id}
      <small>${e.kind==='跨店调用'?'阿姨 #'+e.ayi_id+' · '+store(e.source_id)+' → '+store(e.store_id):((e.previous&&['转派','退回'].includes(e.kind)?h(e.previous)+' → ':'')+h(e.target||'')+' '+store(e.store_id))} · ${date(e.happened_at)}</small></div>`).join(''):empty('暂无操作记录');
  }
  function home(){
    const pending=openRows().filter(r=>!r.owner);
    const due=data.rows.filter(overdue);
    const mine=openRows().filter(r=>r.owner===data.uid);
    const metrics=[
      ['待领取',pending.length,'pool?filter=free','可领取线索',1],
      ['到期跟进',due.length,'pool?filter=due','含逾期客户',3],
      ['我在跟进',mine.length,'mine','进行中的需求',0],
      data.finance?['本月签单',cash(sum(data.deals.filter(x=>date(x.signed_at).startsWith(today().slice(0,7))))),'deals?month=1','按成交人归属',4]:
        ['累计跟进',data.follows.length,'scores?all=1','跟进记录',4]
    ];
    const shortcuts = (manager()
      ? [['本店客户','pool'],['跟进待办','todos'],['本店阿姨','ayis'],['本店员工','accounts'],['面试安排','demands-interviews'],['签单收款','deals'],['本店业绩','scores']]
      : [['跟进待办','todos'],['我的客户','mine'],['阿姨档案','ayis'],['面试安排','demands-interviews'],['签单收款','deals'],['我的业绩','scores']])
      .filter(([,target])=>compactRouteAllowed(target));
    if(getAllowedResources().includes('demands')&&compactRouteAllowed('demands-list'))shortcuts.splice(3,0,['新增需求','demands-list?status=pending&create=1'],['推荐匹配','demands-list?status=matching']);
    const queue=[...due.sort((a,b)=>new Date(a.due)-new Date(b.due)),...pending.reverse()].slice(0,6);
    const heading=manager()?'本店经营':compact()?'我的工作':'工作概览';
    return `<div class="op-welcome"><div><h2>${heading}</h2>
      <span>${today()}　·　${data.scope===null?'全部授权门店':data.scope.map(store).join('、')||'未分配门店'}</span></div>
      ${compact() ? '' : '<div>'+(getAllowedResources().includes('demands')?btn('新增客户及需求','go','demands-list?status=pending&create=1'):'')+btn('业绩考核','go','scores')+btn('进入客户公池 →','go','pool','solid')+'</div>'}</div>
      ${compact() ? '<div class="daily-shortcuts">'+shortcuts.map(([label,target])=>btn(label,'go',target)).join('')+'</div>' : ''}
      <div class="op-metrics">${metrics.map(([label,value,url,detail,i])=>btn(`<span class="op-metric-head"><span class="op-metric-icon">${icon(groups[i][1])}</span><span>${label}</span></span><strong>${value}</strong><small>${detail}</small>`,'go',url,'op-metric')).join('')}</div>
      <div class="op-columns">${card('优先处理',btn('查看全部 →','go','pool','link'),
        queue.length?table('客户 / 服务|当前进度|所属门店|操作',queue.map(r=>tr(client(r),`<em class="${r.owner?'urgent':''}">${r.owner?'到期跟进':'待领取'}</em>`,store(r.store_id),actions(r,true)))):empty('当前没有待领取或到期的客户'))}
        ${card('最近动态',btn('全部记录','go','logs','link'),timeline(data.events.slice(0,5)))}</div>
        ${compact()?'':card('常用入口','',`<div class="op-short">${[...document.querySelectorAll('.tabs .tab:not([hidden])')].filter(b=>['demands-list','ayis','demands-interviews','deals','calls','applications'].includes(b.dataset.route)).map(b=>btn(h(b.textContent)+'　↗','go',b.dataset.route)).join('')}</div>`)}`;
  }
  function paged(rows,render){
    const count=Math.max(1,Math.ceil(rows.length/15));
    page=Math.min(count,Math.max(1,page));
    return render(rows.slice((page-1)*15,page*15))+`<footer class="result-pager"><span aria-live="polite">共 ${rows.length} 条　${page} / ${count}</span>${page>1?btn('上一页','page',page-1):''} ${page<count?btn('下一页','page',page+1):''}</footer>`;
  }
  function customers(){
    const rows=data.rows.filter(r=>(route!=='mine'||r.owner===data.uid)&&
      ({free:!r.owner&&active(r),due:overdue(r),work:active(r)&&!!r.owner,signed:r.status==='已成交',all:true})[filter]&&
      [r.customer_name,r.id,r.phone,r.service_type,r.owner_name].join(' ').includes(keyword));
    const tabs=Object.entries({all:'全部',free:'待领取',work:'跟进中',due:'到期',signed:'已签单'}).filter(([k])=>route!=='mine'||k!=='free')
      .map(([k,v])=>btn(v,'filter',k,k===filter?'solid':'')).join('');
    return card(tabs,`<form id="op-search">${getAllowedResources().includes('demands')?btn('新增客户','go','demands-list?status=pending&create=1','solid'):''}<input name="q" placeholder="客户、编号、服务或老师" value="${h(keyword)}"><button>搜索</button></form>`,
      paged(rows,rs=>table('客户 / 服务|联系电话|门店 / 负责人|状态|下次跟进|操作',rs.map(r=>tr(client(r),h(r.phone),store(r.store_id)+'<small>'+h(r.owner_name||'待领取')+'</small>',r.status==='已成交'?'已签单':h(r.status),date(r.due),actions(r))))));
  }
  function switches(){
    // 视觉第一轮：周期按钮放进同一组，避免卡片头部把按钮均摊到整行。
    return `<div class="op-switches">${['今日','本月','累计'].map(k=>btn(k,'period',k,k===period?'solid':'')).join('')}</div>`;
  }
  const inside=t=>period==='累计'||date(t).startsWith(today().slice(0,period==='本月'?7:10));
  function ledger(){
    const rows=data.deals.filter(x=>inside(x.signed_at));
    return card('签单 '+rows.length+' 笔 · '+cash(sum(rows)),switches(),
      paged(rows,rs=>table('合同 / 签约时间|客户 / 服务|成交人 / 门店|签单额|实收|待收|操作',rs.map(x=>{
        const r=data.rows.find(r=>r.id===x.demand_id);
        const due=Number((x.amount-sum(x.payments)).toFixed(2));
        return tr(h(x.contract_no)+'<small>订单 #'+x.order_id+' · '+date(x.signed_at)+'</small>',h(r?.customer_name||'#'+x.demand_id)+'<small>'+h(x.service)+'</small>',h(x.closer)+'<small>'+store(x.store_id)+'</small>',cash(x.amount),cash(sum(x.payments)),cash(due),(due>0?btn('收款','pay',x.demand_id,'solid'):'已结清')+btn('明细','payments',x.demand_id)+btn('售后','aftercare',x.demand_id)+btn('退款/冲减','adjustments',x.demand_id));
      }),'op-num-4-6')))+card('待签客户',btn('去客户公池','go','pool','link'),table('客户|负责人|操作',openRows().filter(x=>x.editable).slice(0,6).map(r=>tr(client(r),h(r.owner_name||'未分配'),btn('登记签单','sign',r.id)))));
  }
  function calls(){
    // 冗余收敛：调用页只保留档案和记录，发起入口统一为客户公池行内“更多→调用”。
    return card('阿姨归属 · 当前档案','',table('归属门店|阿姨人数',data.inventory.map(x=>tr(x.store_id?store(x.store_id):'待补全归属',x.total))))+card('跨店调用记录',`<div class="op-head-tools">${btn('发起调用','go','pool','link')}${switches()}</div>`,paged(data.events.filter(e=>e.kind==='跨店调用'&&inside(e.happened_at)),rs=>table('调用时间|阿姨|归属门店|调用门店|需求|操作人',rs.map(e=>tr(date(e.happened_at),h(data.ayis.find(a=>a.id===e.ayi_id)?.name||'#'+e.ayi_id),store(e.source_id),store(e.store_id),'#'+e.demand_id,h(e.actor))))));
  }
  function scores(){
    const processFields=['开发','分配','转派','获派','领取','跟进','面试','跨店调用'];
    const processHeaders=['开发','分配','转派','获派','领取','跟进','面试','调用'];
    const moneyFields=['签单','成交额','实收额'];
    const coreFields=data.finance?['跟进','签单','成交额','实收额']:['开发','领取','跟进','面试'];
    const rowsOf=mode=>data.stats[period][mode]||[];
    const cell=(row,key)=>['成交额','实收额'].includes(key)?cash((row[key]||0)/100):(row[key]||0);
    // 视觉第一轮：业绩页默认只展示核心列，完整过程指标折叠到详情。
    const coreTable=mode=>table(
      (mode==='staff'?(data.team?'#|老师':'老师'):'门店')+'|'+coreFields.join('|'),
      rowsOf(mode).map((row,index)=>tr(
        ...(mode==='staff'?(data.team?[`<span class="op-rank">${index+1}</span>`,person(row.id)]:[person(row.id)]):[store(row.id)]),
        ...coreFields.map(key=>cell(row,key)))),
      mode==='staff'&&data.team?'op-num-3':'op-num-2');
    const fullTable=mode=>table(
      (mode==='staff'?'老师':'门店')+'|'+processHeaders.join('|')+(data.finance?'|'+moneyFields.join('|'):''),
      rowsOf(mode).map(row=>tr(
        mode==='staff'?person(row.id):store(row.id),
        ...processFields.map(key=>row[key]||0),
        ...(data.finance?moneyFields.map(key=>cell(row,key)):[]))),
      'op-num-2');
    const expanded=(mode,label)=>`<details class="op-details"><summary>展开${label}全部过程指标</summary>${fullTable(mode)}</details>`;
    const staffRows=rowsOf('staff');
    const storeRows=rowsOf('stores');
    const leader=card(data.team?'员工考核':'我的业绩',switches(),
      staffRows.length?coreTable('staff')+expanded('staff','员工'):empty('本周期暂无员工业绩数据'));
    const signed=data.deals.filter(x=>inside(x.signed_at));
    const paid=data.deals.flatMap(x=>x.payments).filter(x=>inside(x.paid_at));
    const totals=data.finance?card(data.team?'经营汇总':'我的签单与收款',btn('签单台账','go','deals','link'),
      `<div class="op-kpis">
        <div class="op-kpi"><span>签单数</span><strong>${signed.length}</strong></div>
        <div class="op-kpi"><span>签单额</span><strong>${cash(sum(signed))}</strong></div>
        <div class="op-kpi"><span>收款笔数</span><strong>${paid.length}</strong></div>
        <div class="op-kpi"><span>实收额</span><strong>${cash(sum(paid))}</strong></div>
      </div>`):'';
    return card('经营日报',btn('查看日报','go-daily',''), '')+leader+totals+(data.team?card('门店汇总','',
      storeRows.length?coreTable('stores')+expanded('stores','门店'):empty('本周期暂无门店数据')):'');
  }
  function logs(){
    // 冗余收敛：完整业务操作从业绩考核迁到这里，首页和单客户记录仍保留入口。
    return card('业务操作记录',switches(),paged(data.events.filter(e=>inside(e.happened_at)),timeline));
  }
  function paint(){
    // Mirror headers as labels for narrow screens.
    list.innerHTML='<div class="op">'+({home,pool:customers,mine:customers,calls,deals:ledger,scores,logs})[route]()+'</div>';
    for(const t of list.querySelectorAll("table"))for(const row of t.tBodies[0].rows)Array.from(row.cells).forEach((c,i)=>c.dataset.label=t.tHead.rows[0].cells[i].textContent);
  }
  function leave(){
    epoch++;
    dialog?.remove();
    document.body.classList.remove('ops-mode');
    if(list.querySelector('.op'))list.replaceChildren();
    data=null;
  }
  async function render(r,refresh=false){
    const version=++epoch;
    route=r;
    document.body.classList.add('ops-mode');
    if (r==='teachers') return renderTeachers(list,()=>version===epoch);
    if (Object.hasOwn(hubActions, r)) {
      const links = hubActions[r].filter(([, target]) => compactRouteAllowed(target));
      list.innerHTML = '<div class="op">' + card(titles[r], '', links.length
        ? `<div class="op-short role-quick-actions">${links.map(([label, target]) => btn(label,'go',target)).join('')}</div>`
        : empty('暂无已授权的业务功能')) + '</div>';
      return;
    }
    const params=parseHashRoute().params||{};
    if(!refresh){
      page=1;keyword='';
      filter=params.filter||(r==='mine'?'work':'all');
      period=params.all||r!=='scores'&&!params.month?'累计':'本月';
    }
    document.querySelector('.tabs .active')?.closest('details')?.setAttribute('open','');
    list.innerHTML=empty('加载中…');
    try{
      const result=await api('operations');
      if(version!==epoch)return;
      data=result;
      if(data.limited){
        list.innerHTML='<div class="op">'+card('我的功能','',[...document.querySelectorAll('.tabs .tab:not([hidden])')].filter(b=>b.dataset.route!=='home').map(b=>btn(h(b.textContent),'go',b.dataset.route)).join('')||empty('暂无已授权的业务模块'))+'</div>';
        return;
      }
      if((r==='deals'&&!data.finance)||(r==='calls'&&!data.cross))return setRoute('home');
      paint();
    }catch(e){if(version===epoch)list.innerHTML=empty(h(e.message));}
  }
  function popup(action,id){
    if(dialog?.open)dialog.close();
    const r=data.rows.find(x=>x.id===id);
    const x=data.deals.find(x=>x.demand_id===id);
    const title={claim:'确认领取',assign:'分配客户',sign:'登记签单',pay:'登记收款',payments:'收款明细',history:'操作记录',call:'跨店调用',follow:'添加跟进'}[action];
    const field=(name,label,type='text',value='',extra='')=>`<label>${label}<input required type="${type}" name="${name}" value="${h(value)}" ${extra}></label>`;
    const pick=(label,name,items)=>`<label>${label}<select required name="${name}"><option value="">请选择</option>${items.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>`;
    const people=data.staff.map(s=>[s.id,h(s.name)+' · '+store(s.store_id)+' · '+({store_manager:'店长',store_staff:'老师',operator:'运营'}[s.role]||'管理')]);
    const time=date(Date.now()).replace(' ','T');
    let content='';
    if(action==='claim')content='领取后将由你负责跟进这条需求。';
    if(action==='assign')content=pick('分配给','target',people.filter(([v])=>v!==r.owner));
    if(action==='history'){
      const items=data.events.filter(e=>e.demand_id===id);
      // 验收修复：跟进记录优先显示接口返回的员工姓名。
      for(const f of data.follows.filter(f=>f.demand_id===id))items.push({...f,actor:f.operator_name||('账号 '+f.operator_id),kind:'跟进',happened_at:f.contacted_at,target:f.result});
      content=timeline(items.sort((a,b)=>new Date(b.happened_at)-new Date(a.happened_at)));
    }
    if(action==='call')content=pick('阿姨 · 原门店 · 工种','ayi',data.ayis.filter(a=>a.store_id!==r.store_id).map(a=>[a.id,h(a.name)+' · '+store(a.store_id)+' · '+h(a.service_type)]));
    if(action==='follow')content=pick('跟进方式','method',[['phone','电话'],['wechat','微信'],['visit','到店'],['other','其他']])+field('result','跟进结果')+field('nextFollowUpAt','下次跟进（北京时间）','datetime-local');
    if(action==='sign')content=field('contract','新合同编号（同步创建订单）')+field('service','服务项目','text',r.service_type)+pick('实际成交人（业绩归属）','target',people);
    if(['sign','pay'].includes(action))content+=field('time',action==='sign'?'签约时间（北京时间）':'到账时间（北京时间）','datetime-local',time)+field('amount',action==='sign'?'签单金额（元）':'实收金额（元）','number','','min="0.01" step="0.01"');
    if(action==='pay')content+=`<label>收款截图（选填，PNG / JPG，最大 3 MB）<input type="file" accept="image/png,image/jpeg"></label>`;
    if(action==='payments')content=x.payments.map(p=>`<p>${date(p.paid_at)} · ${cash(p.amount)} · ${h(p.actor)} ${p.proof?btn('查看凭证','proof',p.id):''}</p>`).join('')||empty('暂无收款');
    dialog=document.createElement('dialog');
    dialog.className='op';
    dialog.innerHTML=`<form><header><h3>${title} · #${id}</h3>${btn('关闭','close')}</header><p>${h(r?.customer_name)} ${x?h(x.contract_no)+' · 待收 '+cash(x.amount-sum(x.payments)):''}</p>${content}<div role="alert"></div>${['history','payments'].includes(action)?'':'<button class="solid">确认'+title.replace('确认','')+'</button>'}</form>`;
    document.body.append(dialog);
    const node=dialog;
    node.onclose=()=>{node.remove();if(dialog===node)dialog=null;};
    node.showModal();
    if(action==='history'&&r?.editable){
      V15.history('demands',{id:r.id,currentStoreId:r.store_id},node.querySelector('[role=alert]'),data);
    }
    const key=['assign','claim','call','sign','pay'].includes(action)?crypto.randomUUID():null;
    node.querySelector('form').onsubmit=guardDialogSubmit(async e=>{
      const submit=e.submitter||e.currentTarget.querySelector('button:not([type=button])');
      if(!submit)return;
      if(submit)submit.disabled=true;
      const p={id,key,expected:r?.owner,...Object.fromEntries(new FormData(e.target))};
      try{
        const file=node.querySelector('[type=file]')?.files[0];
        if(file){
          if(file.size>3145728)throw Error('截图不能超过 3 MB');
          p.image=await new Promise((resolve,reject)=>{
            const reader=new FileReader();
            reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('图片读取失败'));reader.readAsDataURL(file);
          });
        }
        if(!node.open)return;
        for(const k of ['time','nextFollowUpAt'])if(p[k])p[k]+=':00+08:00';
        await api(action==='follow'?'demands/'+id+'/follow-ups':'operations/'+action,{method:'POST',body:JSON.stringify(p)});
        if(node.isConnected){node.close();await render(route,true);}
      }catch(err){node.querySelector('[role=alert]').textContent=err.message;}
      finally{if(submit)submit.disabled=false;}
    });
  }
  function businessDialog(title,content){
    if(dialog?.open)dialog.close();
    const node=document.createElement('dialog');
    node.className='op';
    node.innerHTML=`<div><header><h3>${h(title)}</h3><button type="button" data-close>关闭</button></header>${content}<p role="alert"></p></div>`;
    dialog=node;document.body.append(node);
    node.onclose=()=>{node.remove();if(dialog===node)dialog=null;};
    node.querySelector('[data-close]').onclick=()=>node.close();
    node.showModal();
    return node;
  }

  async function openAftercare(id){
    const epochAtOpen=epoch;
    const {items}=await api('operations/aftercare/'+id);
    if(epochAtOpen!==epoch)return;
    const labels={complaint:'投诉',replacement:'换人',followup:'服务跟进'};
    const node=businessDialog('订单售后',items.map(item=>`<section><h4>${labels[item.kind]} · ${h(item.ayi_name||item.ayi_id)}</h4>
      <p>${h(item.description)} · ${h(date(item.created_at))}</p>
      ${item.history.map(entry=>`<p>${h(date(entry.handled_at))} · ${h(person(entry.handled_by))} · ${h(entry.result)}</p>`).join('')}
      <form data-case="${Number(item.id)}"><label>处理结果<input required maxlength="1000" name="result"></label><button>登记结果</button></form></section>`).join('')
      +`<form><label>类型<select name="kind"><option value="complaint">投诉</option><option value="replacement">换人</option><option value="followup">服务跟进</option></select></label>
      <label>关联阿姨编号<input required type="number" min="1" name="ayiId"></label><label>情况说明<input required maxlength="1000" name="description"></label><button>新增售后</button></form>
      <button type="button" data-refund>退款/冲减审批</button>`);
    node.querySelector('[data-refund]').onclick=()=>openAdjustments(id).catch(error=>alert(error.message));
    for(const form of node.querySelectorAll('form')){
      const key=crypto.randomUUID();
      form.onsubmit=guardDialogSubmit(async event=>{
        const button=event.submitter||form.querySelector('button:not([type=button])');
        if(!button)return;
        button.disabled=true;
        try{
          await api('operations/aftercare/'+id,{method:'POST',body:JSON.stringify({...Object.fromEntries(new FormData(form)),key,caseId:form.dataset.case})});
          if(node.open)await openAftercare(id);
        }catch(error){node.querySelector('[role=alert]').textContent=error.message;}
        finally{button.disabled=false;}
      });
    }
  }

  function openDaily(){
    const node=businessDialog('经营日报（北京时间）',`<form><label>日期<select name="period"><option value="today">今日</option><option value="yesterday">昨日</option><option value="week">本周</option><option value="month">本月</option><option value="custom">自定义</option></select></label>
      <label>开始<input name="start" type="date"></label><label>结束<input name="end" type="date"></label><button>查询</button></form><div data-report></div>`);
    const form=node.querySelector('form');
    let sequence=0;
    async function load(){
      const current=++sequence;
      try{
        const params=new URLSearchParams(new FormData(form));
        if(params.get('period')!=='custom'){params.delete('start');params.delete('end');}
        const {rows,finance}=await api('operations/daily?'+params);
        if(current!==sequence||!node.open)return;
        const days=new Map();
        for(const row of rows){
          if(!days.has(row.day))days.set(row.day,{});
          days.get(row.day)[row.metric]=Number(row.value);
        }
        node.querySelector('[role=alert]').textContent='';
        node.querySelector('[data-report]').innerHTML=days.size?[...days].map(([day,r])=>`<section><h4>${h(day)}</h4>
          <p>新增客户 ${r.customers||0} · 阿姨 ${r.ayis||0} · 需求 ${r.demands||0} · 跟进 ${r.followups||0} · 面试 ${r.interviews||0}</p>
          ${finance?`<p>签单 ${r.deals||0} · 成交额 ${cash(r.sales||0)} · 实收 ${cash(r.received||0)} · 退款 ${cash(r.refund||0)} · 冲减 ${cash(r.reversal||0)} · 净收入 ${cash((r.received||0)-(r.refund||0)-(r.reversal||0))}</p>`:''}</section>`).join(''):empty('该时段暂无记录');
      }catch(error){if(current===sequence){node.querySelector('[data-report]').replaceChildren();node.querySelector('[role=alert]').textContent=error.message;}}
    }
    form.onsubmit=e=>{e.preventDefault();load();};
    load();
  }

  async function openAdjustments(id){
    const epochAtOpen=epoch;
    const result=await api('operations/adjustments/'+id);
    if(epochAtOpen!==epoch)return;
    if(dialog?.open)dialog.close();
    const node=document.createElement('dialog');
    node.className='op';
    const states={pending:'待总部审核',approved:'已审核入账',rejected:'已驳回'};
    node.innerHTML=`<div><header><h3>退款和冲减记录</h3><button type="button" data-close>关闭</button></header>
      <p>审核通过仅登记调整台账，不执行资金划转。</p>
      ${result.items.map(item=>`<p>${item.kind==='refund'?'退款':'冲减'} · ${cash(item.amount)} · ${states[item.state]}<small>${h(item.reason)} ${h(item.decision_reason||'')}</small>
        ${result.review&&item.state==='pending'?`<button data-decision="approve" data-adjustment="${Number(item.id)}">通过</button><button data-decision="reject" data-adjustment="${Number(item.id)}">驳回</button>`:''}</p>`).join('')}
      <form><label>类型<select name="kind"><option value="refund">退款</option><option value="reversal">冲减</option></select></label>
      <label>金额（元）<input required name="amount" type="number" min="0.01" step="0.01"></label>
      <label>原因<input required name="reason" maxlength="500"></label><button type="submit">提交总部审核</button></form><p role="alert"></p></div>`;
    dialog=node;document.body.append(node);
    node.onclose=()=>{node.remove();if(dialog===node)dialog=null;};
    node.querySelector('[data-close]').onclick=()=>node.close();
    async function submit(button,action,input){
      button.disabled=true;
      button.dataset.key ||= crypto.randomUUID();
      try{
        await api('operations/adjustments/'+action,{method:'POST',body:JSON.stringify({...input,id,key:button.dataset.key})});
        if(node.open){node.close();await openAdjustments(id);}
      }catch(e){node.querySelector('[role=alert]').textContent=e.message;}
      finally{button.disabled=false;}
    }
    node.querySelector('form').onsubmit=guardDialogSubmit(e=>{
      const button=e.submitter||e.currentTarget.querySelector('button[type=submit]');
      return submit(button,'request',Object.fromEntries(new FormData(e.currentTarget)));
    });
    for(const button of node.querySelectorAll('[data-decision]'))button.onclick=()=>{
      const reason=window.prompt('请填写审核原因');
      if(reason?.trim())return submit(button,button.dataset.decision,{adjustmentId:button.dataset.adjustment,reason});
    };
    node.showModal();
  }
  document.addEventListener('submit',e=>{
    if(e.target.id!=='op-search')return;
    e.preventDefault();keyword=e.target.q.value.trim();page=1;paint();
  });
  document.addEventListener('click',async e=>{
    const b=e.target.closest('.op [data-do]');
    if(!b)return;
    const {do:a,id}=b.dataset;
    if(a==='go')return setRoute(id);
    if(a==='go-daily')return openDaily();
    if(a==='aftercare'){
      try{await openAftercare(Number(id));}catch(e){alert(e.message);}
      return;
    }
    if(a==='close')return dialog.close();
    if(a==='more')return moreActions(Number(id));
    if(a==='adjustments'){
      try{await openAdjustments(Number(id));}catch(e){alert(e.message);}
      return;
    }
    if(a==='proof'){
      const node=dialog;
      try{
        const {image}=await api('operations/receipt/'+id);
        const img=document.createElement('img');img.src=image;img.alt='收款凭证';
        node.querySelector('img')?.remove();node.append(img);
      }catch(err){node.querySelector('[role=alert]').textContent=err.message;}
      return;
    }
    if(a==='page')page=Number(id);
    else if(a==='filter'){filter=id;page=1;}
    else if(a==='period'){period=id;page=1;}
    else return popup(a,Number(id));
    paint();
  });
  return {titles,menu,render,leave,compact,compactRouteAllowed,updateCompactNav};
})();
