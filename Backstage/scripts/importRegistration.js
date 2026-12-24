const fs = require('node:fs');
const path = require('node:path');
const db = require('../db');

const branches = ['安定门','东四','建国门','劲松','亚运村'];
const apply = process.argv.includes('--apply');
const root = process.argv[2];

function readRows() {
  return fs.readdirSync(root).filter(file => /^\d+\.json$/.test(file))
    .sort((a,b) => parseInt(a)-parseInt(b))
    .map(file => {
      const {id,data} = JSON.parse(fs.readFileSync(path.join(root,file),'utf8'));
      const values = data.values.map(value => String(value || '').trim());
      const names = branches.filter(name => values[0].includes(name));
      const staff = data.staff;
      const kind = staff ? (values[4] === '店长' ? 'manager' : 'teacher') : 'store';
      const phone = staff ? values[2].replace(/[\s-]/g,'') : null;
      const fields = staff
        ? ['branch','name','phone','display','position','skills','area','years','intro','workPhone']
        : ['branch','district','address','phone','hours','area','skills','stay','traffic','intro'];
      const details = Object.fromEntries(fields.map((key,i) => [key,values[i]]));
      return {file,id,kind,phone,details,photos:data.pics,branch:names.length===1 && names[0]};
    }).filter(row => row.kind==='store' || String(row.details.name).replace(/\s/g,'') !== '\u8d75\u5e38\u4e50');
}

async function run(client) {
  const {rows:[target]} = await client.query('SELECT current_database() AS name');
  if (target.name !== 'sunshine_beiya_ops_acceptance' ||
      process.env.POSTGRES_HOST !== 'sunshine-beiya-postgres' || process.env.DATABASE_URL) {
    throw Error('target');
  }
  await client.query('SELECT pg_advisory_xact_lock(5188,31)');
  await client.query(fs.readFileSync(path.join(__dirname,'../../database/init/V031__registration_profiles.sql'),'utf8'));
  const inputs = readRows();
  const stats = {newStores:0,store:0,manager:0,teacher:0,linked:0,photos:0,skipped:0,issues:[]};
  for (const branch of branches) {
    let storeId = (await client.query('SELECT store_id FROM registration_branches WHERE branch=$1',[branch])).rows[0]?.store_id;
    const candidates = (await client.query('SELECT id FROM stores WHERE strpos(name,$1)>0',[branch])).rows;
    if (!storeId && candidates.length>1) throw Error('ambiguous branch');
    const form = inputs.find(r => r.branch===branch && r.kind==='store')?.details;
    if (!form) stats.issues.push(branch+' 缺门店表');
    if (!storeId) {
      storeId = candidates[0]?.id;
      if (!storeId) {
        stats.newStores++;
        if (apply) {
          const phone = /^1\d{10}$/.test(form?.phone) ? null : form?.phone;
          const result = await client.query(
            `INSERT INTO stores(name,district,address,phone,business_hours,area,visible)
             VALUES($1,$2,$3,$4,$5,$6,false) RETURNING id`,
            [branch,form?.district,form?.address,phone,form?.hours,form?.area]);
          storeId = result.rows[0].id;
        }
      }
      if (apply) await client.query('INSERT INTO registration_branches VALUES($1,$2)',[branch,storeId]);
    }
  }
  const seen = new Set();
  for (const {file,id,branch,phone,photos,details,kind} of inputs) {
    const key = phone || branch;
    if (!branch || !id || (kind!=='store' && (!/^1\d{10}$/.test(phone) || !details.name))
        || !photos.every(pic => /^data:image\/(jpeg|png);base64,[a-zA-Z0-9+/]+=*$/.test(pic))) {
      stats.issues.push(file+' invalid');
      continue;
    }
    const existing = await client.query(
      `SELECT source_id FROM registration_profiles WHERE source_id=$1 OR private_phone=$2
       OR ($2 IS NULL AND kind='store' AND branch=$3)`,[id,phone,branch]);
    if (seen.has(key) || existing.rowCount) {
      stats.skipped++;
      if (seen.has(key) || existing.rows[0]?.source_id !== id) stats.issues.push(file+' duplicate');
      continue;
    }
    seen.add(key);
    let account = null;
    if (phone) {
      const {rows} = await client.query('SELECT id,name,role,store_id FROM backstage_accounts WHERE phone=$1',[phone]);
      const match = rows[0];
      const expected = kind==='manager' ? 'store_manager' : 'store_staff';
      const store = await client.query('SELECT id FROM stores WHERE strpos(name,$1)>0',[branch]);
      if (rows.length===1 && match.name===details.name && match.role===expected &&
          store.rows.some(row=>row.id===match.store_id)) {
        account = match.id;
        stats.linked++;
      } else if (rows.length) stats.issues.push(file+' account mismatch');
    } else if (inputs.some(r=>r.phone===details.phone)) stats.issues.push(branch+' 私号冲突');
    if (apply) await client.query(
      `INSERT INTO registration_profiles(source_id,branch,kind,private_phone,account_id,details,photos)
       VALUES($1,$2,$3,$4,$5,$6,$7)`,[id,branch,kind,phone,account,details,photos]);
    stats[kind]++;
    stats.photos+=photos.length;
  }
  return stats;
}

db.transaction(async client => {
  const stats = await run(client);
  if (!apply) throw Object.assign(Error('preview'),{stats});
  return stats;
}).then(console.log).catch(error => {
  if (error.stats) console.log('preview',error.stats);
  else {
    console.error('Import failed',error.code || error.name);
    process.exitCode=1;
  }
}).finally(db.closePool);
