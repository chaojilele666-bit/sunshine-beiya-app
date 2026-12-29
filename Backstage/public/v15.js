/* global parseIntake */
const V15 = (() => {
  const groups = {
    ayis: [
      ['基本资料','name phone age hometown source'],
      ['职业照片','image'],
      ['工作经历','experience workHistory intro'],
      ['工种及技能','serviceType skills'],
      ['求职意向','liveType businessStatus'],
      ['薪资及档期','salary availableTime'],
      ['证件及审核','idCardImage healthCertImage skillCertImage status visible featured featuredTitle'],
      ['所属门店及负责人','storeId']
    ],
    demands: [
      ['客户资料','customerName phone source city address'],
      ['用工需求','serviceType startTime budget familyInfo'],
      ['跟进与状态','consultant followNote status lostReason']
    ]
  };
  function el(tag,text,cls) {
    const node=document.createElement(tag);
    if(text!=null)node.textContent=text;
    if(cls)node.className=cls;
    return node;
  }
  function button(label,action,cls='secondary'){
    const b=el('button',label,cls);
    b.type='button';
    b.onclick=action;
    return b;
  }
  function openField(input) {
    const section=input.closest('details');
    if(section)section.open=true;
    input.focus();
    input.scrollIntoView({block:'center'});
  }
  const fields={
    ayis:{name:'姓名',phone:'手机号',age:'年龄',hometown:'籍贯',serviceType:'工种',experience:'经验（年）',skills:'技能',salary:'薪资',liveType:'住家意向',availableTime:'上户时间'},
    demands:{customerName:'客户姓名',phone:'手机号',city:'城市',address:'区域或地址',serviceType:'工种',budget:'预算',startTime:'上户时间',familyInfo:'家庭情况及要求'}
  };
  function intake(form,kind,trigger) {
    const modal=el('dialog',null,'v15-intake');
    const source=el('textarea'),results=el('div',null,'v15-results');
    source.placeholder='粘贴微信消息或多行资料';
    source.autocomplete='off';
    source.spellcheck=false;
    source.value=trigger.original||'';
    const title=el('h2','粘贴信息，自动填写');
    const help=el('p','仅在本机识别。勾选要填入的字段，原文不随表单提交。');
    const explain=el('p','','v15-help');
    const apply=button('填入已选字段',()=>{
      const chosen=entries.filter(e=>e.check.checked && e.editor.value.trim());
      const overwrite=chosen.filter(e=>e.target.value && e.target.value!==e.editor.value.trim());
      if(overwrite.length&&!confirm('确认替换已填写的'+overwrite.map(e=>e.label).join('、')+'？'))return;
      if(!form.contains(trigger))return modal.close();
      for(const e of chosen){
        e.target.value=e.editor.value.trim();
        for(const type of ['input','change'])e.target.dispatchEvent(new Event(type,{bubbles:true}));
      }
      trigger.original=source.value;
      modal.close();
      if(chosen.length)openField(chosen[0].target);
    },'');
    apply.disabled=true;
    let entries=[];
    function reset(){
      entries=[];
      results.replaceChildren();
      apply.disabled=true;
      explain.textContent='';
    }
    source.oninput=reset;
    const parse=button('识别并预览',()=>{
      reset();
      const {values,conflicts}=parseIntake(source.value,kind);
      for(const [key,label] of Object.entries(fields[kind])){
        const target=form.elements.namedItem(key);
        if(!target)continue;
        const row=el('div',null,'v15-result');
        const check=el('input');
        check.type='checkbox';
        check.setAttribute('aria-label','填入'+label);
        const editor=target.cloneNode(true);
        editor.removeAttribute('name');
        editor.removeAttribute('id');
        editor.required=false;
        editor.setAttribute('aria-label',label);
        editor.value=values[key]||'';
        editor.oninput=()=>{check.checked=!!editor.value.trim();};
        check.checked=!!editor.value&&!target.value;
        const note=el('small',conflicts[key]?'有歧义 · '+conflicts[key].join(' / '):editor.value?'已识别':'未识别');
        if(target.value)note.textContent+=' · 已有内容，默认保留';
        row.append(check,el('span',label),editor,note);
        results.append(row);
        entries.push({target,label,editor,check});
      }
      apply.disabled=false;
      explain.textContent='请核对姓名、号码、工种和金额，疑似多项的字段留空。';
    });
    const actions=el('footer');
    actions.append(button('取消',()=>modal.close()),apply);
    modal.append(title,help,source,parse,explain,results,actions);
    modal.onclose=()=>modal.remove();
    document.body.append(modal);
    modal.showModal();
    source.focus();
  }
  let stores=[];
  function setStores(rows,user) {
    stores=rows.map(({id,name})=>({id,name}));
    if(!stores.length && user?.storeId)stores=[{id:user.storeId,name:user.store?.name||'本店 #'+user.storeId}];
  }
  const storeLabel=id=>stores.find(s=>Number(s.id)===Number(id))?.name||'门店 #'+id;
  let tracked=null;
  function attach(form,kind,record) {
    tracked=null;
    if(!groups[kind])return;
    const actions=form.querySelector('.form-actions');
    if(!actions)return;
    const dirty=()=>{if(form.contains(actions))tracked=actions;};
    form.oninput=dirty;
    form.onchange=dirty;
    const defs=groups[kind];
    if(!record){
      const start=button('粘贴信息，自动填写',()=>intake(form,kind,start),'v15-paste');
      actions.before(start);
    }
    for(const [i,[title,keys]] of defs.entries()){
      const section=el('details',null,'v15-group');
      section.open=i===0 || (kind==='demands'&&i===1);
      const body=el('div',null,'v15-fields');
      section.append(el('summary',title),body);
      for(const key of keys.split(' ')){
        const input=form.elements.namedItem(key);
        const field=input?.closest('.field');
        if(!field)continue;
        body.append(field);
        if(!record && ['serviceType','liveType'].includes(key) && input.tagName==='SELECT'){
          input.prepend(new Option('请选择','',true,true));
          input.value='';
        }
        if(['name','customerName','phone'].includes(key))input.required=true;
        if(!record && ['featured','visible'].includes(key))input.value='false';
        if(!record && key==='source')input.value='后台录入';
        if(key==='storeId' && stores.length){
          field.querySelector('label').textContent='所属门店';
          const select=el('select');
          select.name=key;
          select.add(new Option('待分配',''));
          for(const store of stores)select.add(new Option(store.name,store.id));
          if(input.value&& !stores.some(s=>String(s.id)===input.value))select.add(new Option(storeLabel(input.value),input.value));
          select.value=input.value||(!record&&currentUser?.storeId?String(currentUser.storeId):'');
          input.replaceWith(select);
        }
        if(key==='phone')input.inputMode='tel';
        if(['age','experience'].includes(key))input.min='0';
        if(key==='skills'){
          const tags=el('div',null,'v15-tags');
          for(const skill of ['家常菜','面食','辅食','早教','养老护理','收纳','保洁']){
            tags.append(button(skill,()=>{
              const all=new Set(input.value.split(/[,，、]/).map(v=>v.trim()).filter(Boolean));
              if(all.has(skill))all.delete(skill);else all.add(skill);
              input.value=[...all].join(',');
              input.dispatchEvent(new Event('input',{bubbles:true}));
            }));
          }
          field.append(tags);
        }
      }
      if(body.children.length)actions.before(section);
    }
    if(record?.id&&kind==="ayis")history(kind,record,actions);
  }
  const dirty=()=>tracked?.isConnected;
  document.addEventListener('input',event=>{
    const extra=event.target.closest('.teacher-admin form,#form[data-mode="demand-detail"],#form[data-mode="demand-match"]');
    if(extra&&!event.target.matches('[data-match-search]'))tracked=extra.firstElementChild;
  });
  function guard(){
    if(!dirty())return true;
    if(!confirm('有未保存的修改，确认放弃吗？'))return false;
    tracked=null;
    return true;
  }
  const wide=matchMedia('(min-width:761px)');
  wide.addEventListener('change',()=>{const dates=document.querySelector('.v15-dates');if(dates)dates.open=wide.matches;});
  window.addEventListener('beforeunload',event=>{
    if(dirty()){event.preventDefault();event.returnValue='';}
  });
  document.addEventListener('click',event=>{
    if(!dirty()||!event.target.closest('.op [data-do="go"],#backHomeBtn,#clearBtn,#addBtn,.tabs button,.role-workbench-nav a,[data-route],#list button,#closeEditorBtn'))return;
    if(!guard()){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  document.addEventListener('invalid',event=>{
    if(!event.target.closest('.v15-group'))return;
    const first=event.target.form.querySelector(':invalid');
    if(first===event.target)openField(first);
    else event.preventDefault();
  },true);
  let pageKey='',page=1,filter='';
  function paginate(records,key,kind) {
    if(key!==pageKey){pageKey=key;page=1;filter='';}
    const bar=el('div',null,'v15-bar');
    const filters=kind==='ayis' ? {'可推荐':r=>r.recommendable,'档期待确认':r=>r.scheduleNeedsConfirmation,'未上架':r=>!r.visible} : {};
    const subset=filters[filter]?records.filter(filters[filter]):records;
    const pages=Math.ceil(subset.length/10)||1;
    page=Math.min(page,pages);
    if(kind==='ayis')for(const label of ['全部',...Object.keys(filters)]){
      const active=(filter||'全部')===label;
      const toggle=button(label,()=>{filter=label==='全部'?'':label;page=1;renderList();},active?'':'secondary');
      toggle.setAttribute('aria-pressed',String(active));
      bar.append(toggle);
    }
    if(pages>1){
      const step=(name,n)=>{
        const b=button(name,()=>{page+=n;renderList();list.scrollIntoView({block:'start'});});
        b.disabled=page+n<1||page+n>pages;
        return b;
      };
      bar.append(step('上一页',-1),el('span',page+' / '+pages),step('下一页',1));
    }
    if(bar.children.length)bar.append(el('span',subset.length+' 条'));
    return {rows:subset.slice((page-1)*10,page*10),mount(list){
      if(bar.children.length)list.querySelector('article.record')?.before(bar);
      if(bar.children.length&&!bar.isConnected)list.prepend(bar);
      if(!subset.length&&filter){
        const empty=list.querySelector('p.muted:last-child');
        if(empty)empty.textContent='没有符合筛选条件的档案。';
      }
    }};
  }
  function summary(item){
    const store=item.storeId||item.currentStoreId;
    const owner=item.currentOwnerAccountId;
    const rows=[
      [item.age?item.age+' 岁':'',item.hometown,item.serviceType,item.experience!=null?item.experience+' 年经验':'',item.liveType],
      [item.salary||formatSalaryRange(item.minSalary,item.maxSalary),item.availableFrom?formatDateOnly(item.availableFrom):item.availableTime,displayAyiServiceStatus(item.serviceStatus),item.scheduleNeedsConfirmation?'档期待确认':'',item.recommendable?'可推荐':'不可推荐'],
      [store?V15.storeLabel?.(store)||'门店 #'+store:'待分店',owner?'负责人 #'+owner:'待分配',item.businessStatus,item.visible?'已上架':'未上架']
    ];
    return rows.map(row=>'<div class="record-line">'+escapeHtml(row.filter(Boolean).join(' · '))+'</div>').join('');
  }
  function history(kind,record,before,snapshot){
    const block=el('details',null,'v15-group v15-history');
    const body=el('div',null,'v15-personal');
    block.append(el('summary',kind==='ayis'?'业务跟进与档案历史':'派单、推荐、面试与成交记录'),body);
    before.before(block);
    const id=Number(record.id),ayi=kind==='ayis';
    let busy=false;
    const load=async()=>{
      if(busy||!block.open)return;
      busy=true;
      body.replaceChildren(el('p','加载中…'));
      const entries=[],errors=[];
      const add=(at,...parts)=>entries.push({at,text:parts.filter(Boolean).join(' · ')});
      const tasks=[];
      function read(label,path,fn){
        tasks.push((path==='operations'&&snapshot?Promise.resolve(snapshot):api(path)).then(fn).catch(()=>errors.push(label+'加载失败')));
      }
      const allowed=getAllowedResources();
      if(allowed.includes('appointments'))read('面试','appointments',rows=>{
        for(const r of rows)if(Number(ayi?r.ayiId:r.demandId)===id)
          add(r.date||r.createdAt,'面试 #'+r.id,ayi?'需求 #'+r.demandId:r.ayiName,r.status,r.interviewResult,r.nextStep);
      });
      if(ayi&&allowed.includes('demands'))read('推荐','ayis/'+id+'/recommendations',data=>{
        for(const r of data.matches)add(r.createdAt,'推荐','需求 #'+r.demandId,r.status);
      });
      if(ayi&&['boss','operator'].includes(currentUser.role))read('档案','ayis/'+id+'/status-history',data=>{
        for(const r of data.history)add(r.createdAt,r.changeType,r.changedByName,r.afterData?.businessStatus);
      });
      if(!ayi)read('推荐','demands/'+id+'/matches',data=>{
        for(const r of data.matches)add(r.createdAt,'推荐',r.ayiName||'阿姨 #'+r.ayiId,r.status,r.recommendNote);
      });
      let owner='';
      if(allowed.includes('demands'))read('业务','operations',data=>{
        if(data.limited)return;
        const row=ayi?null:data.rows.find(r=>Number(r.id)===id);
        const storeId=ayi?record.storeId||record.currentStoreId:row?.store_id||record.currentStoreId;
        const staffId=record.currentOwnerAccountId||record.assignedOperatorId;
        owner=[data.stores.find(s=>s.id===storeId)?.name|| (storeId?'门店 #'+storeId:'待分店'),row?.owner_name||data.staff.find(s=>s.id===staffId)?.name||record.consultant||(staffId?'负责人 #'+staffId:'待分配')].join(' · ');
        if(!snapshot)for(const r of data.events)if(Number(ayi?r.ayi_id:r.demand_id)===id)
          add(r.happened_at,r.kind,r.actor,r.previous?[r.previous,r.target].filter(Boolean).join(' → '):r.target,'需求 #'+r.demand_id);
        if(!ayi&&data.finance)for(const r of data.deals.filter(d=>Number(d.demand_id)===id)){
          add(r.signed_at,'签单',r.contract_no,'¥'+r.amount,r.closer);
          for(const p of r.payments||[])add(p.paid_at,'收款','¥'+p.amount,p.actor);
        }
      });
      await Promise.all(tasks);
      busy=false;
      if(!block.isConnected)return;
      body.replaceChildren();
      if(owner)body.append(el('strong',owner));
      if(errors.length)body.append(button(errors.join('、')+' · 重试',load));
      else if(!entries.length)body.append(el('p','暂无可见记录'));
      for(const e of entries.sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0))){
        const node=el('article');
        node.append(el('small',e.at?formatDateTime(e.at):'时间未记录'),el('div',e.text));
        body.append(node);
      }
    };
    block.ontoggle=load;
  }
  function quickFind(anchor,nodes,placeholder) {
    if(!nodes.length)return;
    const bar=el('div',null,'v15-find');
    const input=el('input'),count=el('span');
    input.type='search';
    input.placeholder=placeholder;
    input.setAttribute('aria-label',placeholder);
    count.setAttribute('aria-live','polite');
    const entries=Array.from(nodes,node=>[node,(node.querySelector('summary')||node).textContent.toLowerCase().replace(/\s+/g,'')]);
    input.oninput=()=>{
      const words=input.value.toLowerCase().trim().split(/\s+/);
      let visible=0;
      for(const [node,index] of entries){
        node.hidden=!words.every(w=>index.includes(w));
        if(!node.hidden)visible++;
      }
      count.textContent=visible+' / '+entries.length;
    };
    input.oninput();
    bar.append(input,count);
    anchor.after(bar);
  }
  return {quickFind,setStores,storeLabel,attach,guard,paginate,summary,history,saved(){tracked=null;}};
})();
