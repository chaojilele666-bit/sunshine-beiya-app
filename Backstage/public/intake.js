// Pure local extraction. No storage, network, or automatic writes.
function parseIntake(input, kind) {
  const text=String(input).normalize('NFKC').replace(/\r\n?/g,'\n').trim();
  const worker=kind==='ayis';
  const values={}, conflicts={};
  const add=(key,raw)=>{
    const value=String(raw??'').trim();
    if(!value)return;
    if(conflicts[key]) {
      if(!conflicts[key].includes(value))conflicts[key].push(value);
    } else if(values[key] && values[key]!==value) {
      conflicts[key]=[values[key],value];
      delete values[key];
    } else values[key]=value;
  };
  const each=(pattern,key,convert=m=>m[1])=>{
    for(const m of text.matchAll(pattern))add(key,convert(m));
  };
  const name=worker?'name':'customerName';
  each(/(?:^|[\s,;。])(?:姓名|客户姓名|阿姨姓名|联系人|称呼|客户)\s*[:：]?\s*([\u4e00-\u9fff·]{2,6})(?=$|[\s,;。0-9])/gu,name);
  if(!values[name]&&!conflicts[name]){
    const m=text.match(/^([\u4e00-\u9fff]{1,3}(?:阿姨|女士|先生|老师|姐))(?=$|[\s,;。0-9])/u);
    if(m&&!/^(?:找|需要|招聘|住家|急需|求)/.test(m[1]))add(name,m[1]);
  }
  each(/(?:^|[^\d])(?:\+?86[ -]?)?(1[3-9]\d[ -]?\d{4}[ -]?\d{4})(?!\d)/g,'phone',m=>m[1].replace(/[ -]/g,''));
  const safeText=text.replace(/(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4}/g,' ');
  const clauses=safeText.split(/[,，。;；\n]+/).map(s=>s.trim()).filter(Boolean);
  const jobs=[['育儿嫂',/育儿嫂|育婴师|育婴嫂/],['月嫂',/月嫂/],['住家保姆',/住家保姆/],['小时工',/小时工|钟点工/],['老人陪护',/老人陪护|护老|养老护理|照顾老人|照护老人/]];
  const positive=clauses.filter(c=>!/(?:不做|不需要|不要|不接|不能|不会|不含|不考虑|不擅长|拒绝|无须)/.test(c));
  const explicit=positive.filter(c=>/工种|岗位|服务类型|求职|需要|招聘|应聘/.test(c));
  for(const [job,pattern] of jobs){
    if((explicit.some(c=>jobs.some(([,re])=>re.test(c)))?explicit:positive)
      .some(c=>pattern.test(c.replace(/(?:不住家|非住家)保姆/g,''))))add('serviceType',job);
  }
  const live=[];
  for(const c of clauses){
    if(/不住家|非住家|白班|走读/.test(c))live.push('不住家');
    else if(/住家可协商|住家均可/.test(c))live.push('可协商');
    else if(/住家/.test(c)&&!/(不需要|不要|不做|不接)住家/.test(c))live.push('住家');
  }
  const salary=worker?'salary':'budget';
  const time=worker?'availableTime':'startTime';
  for(const c of clauses){
    if(/(?:不接受|不要|拒绝|低于|高于|不到|不低于|至少|起步)/.test(c))continue;
    if(!/(?:薪资|工资|月薪|预算|待遇|期望|住家|白班|元|块|\/月)/.test(c))continue;
    if(/(?:1[3-9]\d[ -]?\d{4}[ -]?\d{4}|岁|个月|年经验)/.test(c)&&!/(?:薪资|工资|月薪|预算|待遇|期望)/.test(c))continue;
    for(const m of c.matchAll(/(?:^|[^\d.])(\d{3,5})(?:\s*[-~至到—–]\s*(\d{3,5}))?(?![\d.年月日岁])/g)){
      if(/(?:楼|号|室|平|米|天|周|小时|公斤)/.test(c.slice(m.index+m[0].length).trim().slice(0,1)))continue;
      if(m[2]&&Number(m[2])<Number(m[1]))continue;
      if(/[-~至到—–]\s*$/.test(c.slice(0,m.index+1))||/^\s*[-~至到—–]/.test(c.slice(m.index+m[0].length)))continue;
      add(salary,m[2]?m[1]+'-'+m[2]:m[1]);
    }
    if(/面议/.test(c))add(salary,'面议');
  }
  each(/((?:随时|尽快|立即|明天|今天|下周[一二三四五六日]?|下月初?|本周[一二三四五六日]?|[一二三四五六七八九十\d]+天后|(?:\d{4}年)?\d{1,2}月\d{1,2}[日号])\s*(?:上户|入户|到岗|上班)?)/g,time,m=>{
    const before=text.slice(Math.max(0,m.index-4),m.index);
    const after=text.slice(m.index+m[0].length).trim();
    if(/(?:不能|无法|不要|不接受|出生|面试|联系|体检|签约)\s*$/.test(before)||/^(?:面试|联系|体检|签约|出生|电话|沟通|可面试|发工资)/.test(after))return '';
    return m[1];
  });
  each(/(?:上户时间|到岗时间|档期)\s*:\s*(\d{4}-\d\d-\d\d|可协商)/g,time);
  if(worker){
    for(const v of live)add('liveType',v);
    each(/(?:^|[^\d])(\d{2})\s*岁(?!宝宝|孩子|老人|小孩)/g,'age',m=>+m[1]>=18&&+m[1]<=80&&!/照顾|照护|护理|陪护/.test(text.slice(Math.max(0,m.index-4),m.index+1))?m[1]:'');
    each(/(?:年龄|年纪)\s*:?\s*(\d{2})(?!\d)/g,'age',m=>+m[1]>=18&&+m[1]<=80?m[1]:'');
    each(/(?:家政|从业|工作|经验|工龄|做了?|入行)\s*:?\s*(\d{1,2})\s*年|(?:^|[^\d])(\d{1,2})\s*年(?:家政|工作|从业)?经验/g,'experience',m=>+(m[1]||m[2])<=50?(m[1]||m[2]):'');
    each(/(?:籍贯|老家|户籍)\s*:?\s*([\u4e00-\u9fff]{2,9}?)(?:人)?(?=$|[\s,;。])/g,'hometown');
    if(!values.hometown&&!conflicts.hometown)each(/(北京|天津|河北|山西|内蒙古|辽宁|吉林|黑龙江|上海|江苏|浙江|安徽|福建|江西|山东|河南|湖北|湖南|广东|广西|海南|重庆|四川|贵州|云南|西藏|陕西|甘肃|青海|宁夏|新疆)(?:省|市)?人/g,'hometown');
    const skills=['家常菜','面食','辅食','早教','收纳','保洁','熨烫','照顾老人','照顾宝宝','月子餐','陪诊','做饭','病人护理'];
    const found=skills.filter(v=>positive.some(c=>c.includes(v)));
    if(found.length)add('skills',found.join(','));
  } else {
    for(const m of safeText.matchAll(/(?:地址|区域|地点)\s*:\s*([^,;\n。]+)/g)){
      if(!/证件|身份证|电话|手机/.test(m[1]))add('address',m[1]);
    }
    if(!values.address&&!conflicts.address)each(/((?:北京(?:市)?)?(?:东城|西城|朝阳|丰台|海淀|石景山|顺义|通州|大兴|昌平|房山|怀柔|平谷|门头沟|密云|延庆)区)/g,'address');
    if(/北京市?/.test(text)&&!/非北京|不在北京/.test(text))add('city','北京');
    const info=clauses.filter(c=>/宝宝|孩子|小孩|老人|家庭|要求|经验|照顾|照护|护理|做饭|面食|保洁/.test(c)&&!/\d{7}|电话|手机|身份证/.test(c));
    if(new Set(live).size>1)conflicts.familyInfo=[...new Set(live)];
    else if(info.length||live.length)add('familyInfo',[live[0],...info].filter(Boolean).join('；'));
  }
  return {values,conflicts};
}

if(typeof module!=='undefined')module.exports=parseIntake;
