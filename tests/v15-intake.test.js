const test=require('node:test');
const assert=require('node:assert/strict');
const parse=require('../Backstage/public/intake');
const workers=[
 ['王阿姨，48岁，河南人，做家政8年，会做家常菜、面食，照顾老人，住家6500元，随时上户。',{name:'王阿姨',age:'48',hometown:'河南',experience:'8',skills:'家常菜,面食,照顾老人',serviceType:'老人陪护',liveType:'住家',salary:'6500',availableTime:'随时上户'}],
 ['联系人：李姐\n电话：１３９００００００００',{name:'李姐',phone:'13900000000'}],
 ['张阿姨；工种：月嫂；山西人',{name:'张阿姨',serviceType:'月嫂',hometown:'山西'}],
 ['姓名:陈静 45岁 工龄:6年',{name:'陈静',age:'45',experience:'6'}],
 ['赵阿姨，四川省人、擅长辅食',{name:'赵阿姨',hometown:'四川',skills:'辅食'}],
 ['郑女士，做了12年。家常菜',{name:'郑女士',experience:'12',skills:'家常菜'}],
 ['白班 育婴师，到岗时间：2027-01-02',{liveType:'不住家',serviceType:'育儿嫂',availableTime:'2027-01-02'}],
 ['经验5年，保洁、收纳',{experience:'5',skills:'收纳,保洁'}],
 ['钟点工 走读 早教',{serviceType:'小时工',liveType:'不住家',skills:'早教'}],
 ['老家：黑龙江，月薪：7800',{hometown:'黑龙江',salary:'7800'}],
 ['从业 9 年，工资 8000 到 9500 元',{experience:'9',salary:'8000-9500'}],
 ['非住家保姆，今天到岗',{liveType:'不住家',availableTime:'今天到岗',serviceType:null}],
 ['照顾78岁老人，月薪7000',{age:null,salary:'7000'}],
 ['年龄:48，电话 +86 139-0000-0001',{age:'48',phone:'13900000001'}],
 ['微信 12345，工资面议',{salary:'面议',phone:null}],
 ['月嫂/育儿嫂，档期:可协商',{serviceType:null,availableTime:'可协商'},'serviceType'],
 ['13800000000；13900000000',{phone:null},'phone'],
 ['住家，不住家',{liveType:null},'liveType'],
 ['55岁，56岁',{age:null},'age'],
 ['工资6500元，月薪7500',{salary:null},'salary'],
 ['不会做面食，不做月嫂',{skills:null,serviceType:null}],
 ['34岁，住家保姆，工作10年',{age:'34',serviceType:'住家保姆',experience:'10'}],
 ['河南人，白班，5年家政经验',{hometown:'河南',experience:'5',liveType:'不住家'}],
 ['住家可协商；技能：月子餐',{liveType:'可协商',skills:'月子餐'}],
 ['明天入户，育儿嫂。电话 139 0000 0002',{serviceType:'育儿嫂',phone:'13900000002',availableTime:'明天入户'}],
 ['急需阿姨，联系电话缺失',{name:null,phone:null}],
 ['90岁，照顾老人，工资另谈',{age:null,serviceType:'老人陪护',salary:null}],
 ['身高165，体重120',{age:null,salary:null}],
 ['女，12年经验；工种：护老',{experience:'12',serviceType:'老人陪护'}],
 ['籍贯：河北省，年龄：43岁',{age:'43',hometown:'河北省'}]
];
const clients=[
 ['朝阳区需要住家育儿嫂，照顾8个月宝宝，预算8000-9000元，下周上户，要求有经验。',{address:'朝阳区',budget:'8000-9000',startTime:'下周上户',familyInfo:'住家；照顾8个月宝宝；要求有经验',serviceType:'育儿嫂'}],
 ['客户姓名：刘芳\n手机13900000003\n地址：北京市东城区',{customerName:'刘芳',phone:'13900000003',city:'北京',address:'北京市东城区'}],
 ['王先生，海淀区，找月嫂',{customerName:'王先生',address:'海淀区',serviceType:'月嫂'}],
 ['李女士 需要住家保姆；预算7000',{customerName:'李女士',budget:'7000',serviceType:'住家保姆'}],
 ['西城区，非住家，照顾老人',{address:'西城区',serviceType:'老人陪护',familyInfo:'不住家；照顾老人'}],
 ['朝阳区，预算:8000~10000',{budget:'8000-10000',address:'朝阳区'}],
 ['大兴区 钟点工 2天后上户',{address:'大兴区',serviceType:'小时工',startTime:'2天后上户'}],
 ['北京通州区，要求会做饭',{city:'北京',address:'北京通州区',familyInfo:'要求会做饭'}],
 ['60平，3口之家，预算面议',{budget:'面议'}],
 ['住家，白班都可以',{familyInfo:null},'familyInfo'],
 ['找育儿嫂或月嫂',{serviceType:null},'serviceType'],
 ['东城或朝阳',{address:null}],
 ['昌平区/顺义区',{address:null},'address'],
 ['预算7000至9000元，立即到岗',{budget:'7000-9000',startTime:'立即到岗'}],
 ['电话:139-0000-0004 地址待定',{phone:'13900000004',address:null}],
 ['不要月嫂，需要小时工',{serviceType:'小时工'}],
 ['下周三到岗，石景山区',{startTime:'下周三到岗',address:'石景山区'}],
 ['朝阳区；照顾6个月孩子，预算：8500/月',{budget:'8500',familyInfo:'照顾6个月孩子'}],
 ['地址：望京小区3号楼，预算8000—9300',{address:'望京小区3号楼',budget:'8000-9300'}],
 ['联系人:林女士;电话 13900000005。下月初上户',{customerName:'林女士',phone:'13900000005',startTime:'下月初上户'}],
 ['延庆区，工作时间可协商',{address:'延庆区',startTime:null}],
 ['预算5000，预算8000',{budget:null},'budget'],
 ['上户时间:2027-02-01，8个月宝宝',{startTime:'2027-02-01',familyInfo:'8个月宝宝'}],
 ['下周或明天上户',{startTime:null},'startTime'],
 ['客户：周先生，服务类型：育婴嫂',{customerName:'周先生',serviceType:'育儿嫂'}],
 ['预算8000-6000',{budget:null}],
 ['找阿姨，北京',{city:'北京',customerName:null}],
 ['全天，工资未定',{budget:null,serviceType:null}],
 ['要求有经验，随时上户',{familyInfo:'要求有经验',startTime:'随时上户'}],
 ['<img src=x onerror=alert(1)>',{customerName:null,address:null,phone:null}]
];
workers.push(
 ['明天面试，工资7000元',{availableTime:null,salary:'7000'}],
 ['不能下周上户，今天联系',{availableTime:null}],
 ['期望8000元 联系139 0000 0008',{salary:'8000',phone:'13900000008'}],
 ['住家，月薪不低于8000元',{salary:null}],
 ['住家 308号楼',{salary:null}],
 ['照护 65岁老人，年龄48岁',{age:'48'}]
);
clients.push(
 ['今天沟通，明天签约',{startTime:null}],
 ['预算9000元 电话 139-0000-0009',{phone:'13900000009',budget:'9000'}],
 ['下周面试，下月上户',{startTime:'下月上户'}],
 ['不在北京，找月嫂',{city:null,serviceType:'月嫂'}],
 ['照顾老人 139 0000 0008',{familyInfo:'照顾老人',phone:'13900000008'}],
 ['预算至少8000元',{budget:null}]
);
const stats={};
for(const [kind,rows] of [['ayis',workers],['demands',clients]])rows.forEach(([text,expected,conflict],index)=>{
  test(kind+' local intake '+(index+1),()=>{
    const {values,conflicts}=parse(text,kind);
    if(conflict)assert.ok(conflicts[conflict]);
    for(const [key,want] of Object.entries(expected)){
      const score=stats[key]??={checked:0,correct:0};
      score.checked++;
      assert.equal(values[key]??null,want,key);
      score.correct++;
    }
  });
});
test.after(()=>console.log('intake checks '+JSON.stringify(stats)));
