async function renderTeachers(list, active) {
  list.textContent = '正在读取老师资料…';
  let data;
  try {
    data = await api('teachers');
  } catch {
    if (active()) list.textContent = '老师资料读取失败';
    return;
  }
  if (!active()) return;
  const h = escapeHtml;
  const root = document.createElement('div');
  root.className = 'op teacher-admin';
  root.innerHTML = `<header><strong>老师管理 · ${data.rows.length} 人</strong>
    ${data.staff ? '' : '<button class="solid" type="button">新增老师</button>'}</header>`;
  list.replaceChildren(root);
  if (data.canPreview) {
    const button = document.createElement('button');
    const message = document.createElement('p');
    button.textContent = '生成小程序预览码';
    root.querySelector('header').append(button,message);
    button.onclick = async () => {
      try {
        const {code} = await api('team-preview/issue',{method:'POST'});
        message.textContent = code + ' · 2 分钟内在开发者工具「门店 → 定位选区 → 总部预览」输入，仅限一次';
        setTimeout(()=>{ if (message.textContent.startsWith(code)) message.textContent=''; },120000);
      } catch {
        message.textContent = '请重新登录总部账号';
      }
    };
  }
  const labels = {name:'姓名',display:'对外称呼',position:'岗位',years:'从业年限',skills:'擅长业务',area:'服务区域',intro:'个人介绍'};
  const option = (key,text,current) => `<option value="${h(key)}" ${key===current?'selected':''}>${h(text)}</option>`;
  function editor(row) {
    const entry = document.createElement('details');
    const info = row.details;
    const state = row.listed ? '已上架' : row.reviewed ? '已审核 · 下架' : '待审核';
    const controls = data.boss && row.id ? [
      row.reviewed ? ['reject','撤审'] : ['approve','审核通过'],
      row.authorized ? ['revoke','撤销授权'] : ['authorize','确认已获公开授权'],
      row.listed ? ['hide','下架'] : ['publish','上架']
    ] : [];
    entry.innerHTML = `<summary>
      ${row.photo ? `<img alt="职业照" src="${h(row.photo)}">` : ''}
      <strong>${h(info.name || '新增老师')}</strong>${h(row.branch)} · ${h(info.position || '')}
      <span>${state} · ${row.authorized?'已授权':'未授权'}</span></summary>
      <form><div class="teacher-fields">
        <label>所属门店<select name="branch" ${data.staff?'disabled':''}>
          ${data.branches.map(b=>option(b.branch,b.branch,row.branch)).join('')}</select></label>
        ${Object.entries(labels).map(([key,label])=>{
          const locked = data.staff && ['name','position'].includes(key);
          return `<label>${label}${key==='intro' ? `<textarea name="intro">${h(info.intro)}</textarea>`
            : `<input name="${key}" value="${h(info[key])}" ${locked?'readonly':''}>`}</label>`;
        }).join('')}
        ${row.id?'':'<label>内部核对手机号<input type="tel" required name="phone"></label>'}
        <label>职业照片<input type="file" name="photo" accept="image/png,image/jpeg"></label>
        ${data.boss ? `<label>关联员工账号<select name="accountId"><option value="">未关联</option>
          ${row.account_id && !data.accounts.some(a=>a.id===row.account_id)
            ? option(row.account_id,'已关联 · 暂未启用 #'+row.account_id,row.account_id) : ''}
          ${data.accounts.map(a=>option(a.id,a.name+' · #'+a.id,row.account_id)).join('')}</select></label>` : ''}
      </div><div class="teacher-actions">
        <button type="submit" class="solid">保存并送审</button>
        ${controls.map(([key,text])=>`<button type="button" data-review="${key}">${text}</button>`).join('')}
      </div><p role="alert"></p></form>`;
    const form = entry.querySelector('form');
    form.oninput = () => form.querySelectorAll('[data-review]').forEach(button => { button.disabled = true; });
    async function submit(action) {
      if (form.dataset.busy) return;
      form.dataset.busy = '1';
      const body = {action,revision:row.revision};
      try {
        if (action==='save') {
          const fields = new FormData(form);
          body.details = Object.fromEntries(Object.keys(labels).map(key=>[key,fields.get(key)]));
          body.branch = fields.get('branch');
          if (data.boss) body.accountId = Number(fields.get('accountId')) || null;
          body.phone = fields.get('phone');
          const file = fields.get('photo');
          if (file.size) {
            if (file.size>4194304) throw Error('职业照片不能超过 4MB');
            body.photo = await new Promise((resolve,reject)=>{
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = () => reject(Error('照片读取失败'));
              reader.readAsDataURL(file);
            });
          }
        }
        await api(row.id?'teachers/'+row.id:'teachers',{method:row.id?'PUT':'POST',body:JSON.stringify(body)});
        if (active()) await renderTeachers(list,active);
      } catch (error) {
        form.querySelector('[role=alert]').textContent = error.message || '保存失败';
      } finally {
        delete form.dataset.busy;
      }
    }
    form.onsubmit = event => { event.preventDefault(); submit('save'); };
    form.querySelectorAll('[data-review]').forEach(button => {
      button.onclick = () => submit(button.dataset.review);
    });
    return entry;
  }
  if (!data.staff) root.querySelector('button').onclick = () => {
    const draft = root.querySelector('[data-new]') || editor({details:{},branch:data.branches[0]?.branch});
    draft.dataset.new = '1';
    root.querySelector('header').after(draft);
    draft.open = true;
  };
  for (const row of data.rows) root.append(editor(row));
  V15.quickFind(root.querySelector('header'),root.querySelectorAll(':scope > details'),'搜索老师、门店、岗位或审核状态');
  if (!data.rows.length) root.insertAdjacentHTML('beforeend','<p>暂无关联的老师资料</p>');
  if (data.calls.length) {
    const calls = document.createElement('details');
    calls.innerHTML = '<summary>最近拨号意向</summary>' + data.calls.map(call =>
      `<p>客户 #${call.customer_id} · ${h(call.branch)} · ${h(call.display_name)} · ${new Date(call.created_at).toLocaleString()}</p>`).join('');
    root.append(calls);
  }
}
