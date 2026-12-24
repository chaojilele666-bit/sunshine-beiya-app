const db = require('../db');

const published = ` FROM registration_profiles p
  JOIN registration_branches b USING(branch)
  JOIN stores s ON s.id=b.store_id
  WHERE s.visible AND p.authorized AND p.reviewed AND
    (p.kind='store' OR EXISTS(SELECT 1 FROM published_teachers t WHERE t.id=p.id))`;

function safe(value) {
  const text = String(value || '').normalize('NFKC');
  return /1[3-9]\d{9}/.test(text.replace(/\D/g,'')) ? '' : text;
}

async function catalog(stores, origin, client = db) {
  const {rows} = await client.query(`SELECT b.store_id,b.branch,p.id,p.kind,p.revision,p.details,
    cardinality(p.photos) AS count ${published} ORDER BY p.kind,p.id`);
  const pending = await client.query(`SELECT b.store_id FROM registration_branches b
    JOIN registration_profiles p USING(branch)
    WHERE p.kind='store' AND NOT (p.reviewed AND p.authorized)`);
  const blocked = new Set(pending.rows.map(row => row.store_id));
  return project(stores.filter(store => !blocked.has(Number(store.id))),rows,origin+'/api/registration-photo');
}

function project(stores,rows,photoPath) {
  return stores.map(store => {
    const result = {...store, phone:safe(store.phone)};
    for (const profile of rows.filter(row=>row.store_id===Number(store.id))) {
      const data = profile.details;
      const photos = Array.from({length:profile.count},(_,i) =>
        `${photoPath}/${profile.id}/${i+1}/${profile.revision}`);
      if (profile.kind==='store') {
        Object.assign(result, {
          name:profile.branch, district:safe(data.district), address:safe(data.address),
          phone:safe(data.phone), businessHours:safe(data.hours), area:safe(data.area),
          intro:safe(data.intro), tags:[safe(data.skills)].filter(Boolean),
          image:photos[0] || store.image, gallery:photos.slice(1)
        });
      } else {
        const display = safe(data.display);
        if (!display) continue;
        result.team ||= [];
        result.team.push({id:profile.id,display, position:safe(data.position), skills:safe(data.skills),
          years:safe(data.years), area:safe(data.area), intro:safe(data.intro), photo:photos[0]});
      }
    }
    return result;
  });
}

async function photo(parts, client = db) {
  const {rows} = await client.query(`SELECT p.photos[$2] AS photo ${published}
    AND p.id=$1 AND p.revision=$3`,parts);
  return decodePhoto(rows[0]?.photo);
}

function decodePhoto(image) {
  if (!image) return null;
  const [header,data] = image.split(',');
  return {type:header.slice(5,-7), bytes:Buffer.from(data,'base64')};
}

async function manage(user, method, id, body, client = db) {
  if (user?.role !== 'boss') return [user ? 403 : 401,{error:'仅总部负责人可审核'}];
  if (method==='GET') {
    const {rows} = await client.query(`SELECT p.id,p.kind,p.details,p.photos,p.reviewed,p.authorized,p.revision
      FROM registration_profiles p JOIN registration_branches b USING(branch)
      WHERE b.store_id=$1 AND p.kind='store' ORDER BY p.id`,[id]);
    return [200,rows];
  }
  if (method!=='PUT') return [405,{}];
  const {rows:[row]} = await client.query("SELECT details,kind FROM registration_profiles WHERE id=$1 AND kind='store'",[id]);
  if (!row) return [404,{}];
  const fields = row.kind==='store' ? ['district','address','phone','hours','area','skills','intro']
    : ['display','skills','area','years','intro'];
  const details = {...row.details};
  for (const key of fields) {
    const value = body.details?.[key];
    if (typeof value!=='string' || value.length>4000) return [400,{error:'请核对登记字段'}];
    details[key] = value.trim();
  }
  const updated = await client.query(`UPDATE registration_profiles SET details=$2,reviewed=$3,
    authorized=$4,revision=revision+1,editor=$5,edited_at=now()
    WHERE id=$1 AND revision=$6 RETURNING revision`,
    [id,details,body.reviewed===true,body.authorized===true,user.id,body.revision]);
  return updated.rowCount ? [200,updated.rows[0]] : [409,{error:'资料已更新，请重新打开'}];
}

async function servicePhone(value,client=db) {
  const phone = String(value || '').normalize('NFKC').replace(/[\s()-]/g,'');
  if (!/^\+?\d{7,15}$/.test(phone)) return '';
  const conflict = await client.query('SELECT 1 FROM registration_profiles WHERE private_phone=$1',
    [phone.replace(/^(?:\+86|0086|86)(?=1\d{10}$)/,'')]);
  return conflict.rowCount ? '' : phone;
}

module.exports = {catalog,photo,manage,servicePhone,project,decodePhoto};
