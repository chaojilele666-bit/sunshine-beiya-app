const {test} = require('node:test');
const assert = require('node:assert/strict');
const {catalog} = require('../repositories/registrations');

test('5188 public catalog uses approved profiles without legacy team fields', async () => {
  const client = {async query(sql) {
    assert.match(sql,/s.visible AND p.authorized AND p.reviewed/);
    return {rows:[
      {store_id:1,branch:'A',kind:'store',details:{},count:0},
      {store_id:1,kind:'teacher',details:{display:'T'},count:1,id:2,revision:4}
    ]};
  }};
  const stores = await catalog([{id:1,visible:true,managerName:'old',teamIntro:'old',
    latitude:40,staffCount:12},{id:2,visible:true}], 'http://localhost:5188',client,true);
  assert.equal(stores.length,1);
  assert.equal(stores[0].name,'A');
  assert.equal(stores[0].latitude,40);
  assert.equal(stores[0].team[0].photo,'http://localhost:5188/api/registration-photo/2/1/4');
  for (const key of ['managerName','teamIntro','staffCount']) assert.ok(!(key in stores[0]));
});

test('normal mode also isolates approved registrations from legacy fields and hides pending stores',async()=>{
  const client={query:async sql=>({rows:sql.includes('NOT (p.reviewed')
    ? [{store_id:2}] : [{store_id:1,branch:'A',kind:'store',details:{address:'verified'},count:0}]})};
  const stores=await catalog([{id:1,visible:true,managerName:'private',managerImage:'old',staffCount:12},
    {id:2,visible:true},{id:3,visible:true,name:'legacy'}],'',client,false);
  assert.deepEqual(stores.map(row=>row.id),[1,3]);
  assert.equal(stores[0].address,'verified');
  assert.equal(stores[1].name,'legacy');
  for(const field of ['managerName','managerImage','staffCount']) assert.ok(!(field in stores[0]));
});
