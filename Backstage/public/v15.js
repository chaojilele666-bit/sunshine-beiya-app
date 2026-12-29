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
        if(!record && ['serviceType','liveType','source'].includes(key) && input.tagName==='SELECT'){
          input.prepend(new Option('请选择','',true,true));
          input.value='';
        }
        if(['name','customerName','phone'].includes(key))input.required=true;
        if(!record && key==='featured')input.value='false';
        if(key==='phone')input.inputMode='tel';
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
  }
  const dirty=()=>tracked?.isConnected;
  function guard(){
    if(!dirty())return true;
    if(!confirm('有未保存的修改，确认放弃吗？'))return false;
    tracked=null;
    return true;
  }
  window.addEventListener('beforeunload',event=>{
    if(dirty()){event.preventDefault();event.returnValue='';}
  });
  document.addEventListener('click',event=>{
    if(!dirty()||!event.target.closest('#clearBtn,#addBtn,.tabs button,.role-workbench-nav a,[data-route],#list button,#closeEditorBtn'))return;
    if(!guard()){event.preventDefault();event.stopImmediatePropagation();}
  },true);
  document.addEventListener('invalid',event=>{
    if(!event.target.closest('.v15-group'))return;
    const first=event.target.form.querySelector(':invalid');
    if(first===event.target)openField(first);
    else event.preventDefault();
  },true);
  return {attach,guard,saved(){tracked=null;}};
})();
