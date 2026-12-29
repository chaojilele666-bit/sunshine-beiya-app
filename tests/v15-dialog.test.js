const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const sandbox={document:{addEventListener(){}}};
vm.runInNewContext(fs.readFileSync(require.resolve('../Backstage/public/operations.js'),'utf8'),sandbox);

test('simultaneous form submissions use one request and always cancel native navigation',async()=>{
  let calls=0,prevented=0;
  const event={preventDefault(){prevented++;}};
  const submit=sandbox.guardDialogSubmit(async()=>{calls++;});
  await Promise.all([submit(event),submit(event)]);
  assert.equal(calls,1);
  assert.equal(prevented,2);
  await submit(event);
  assert.equal(calls,2);
});

test('failure releases the dialog and does not block a different form',async()=>{
  const event={preventDefault(){}};
  let calls=0;
  const first=sandbox.guardDialogSubmit(async()=>{if(++calls===1)throw Error('offline');});
  const other=sandbox.guardDialogSubmit(async()=>{calls++;});
  await Promise.all([assert.rejects(first(event),/offline/),other(event)]);
  await first(event);
  assert.equal(calls,3);
});
