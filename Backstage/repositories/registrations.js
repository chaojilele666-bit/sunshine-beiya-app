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

async function catalog(stores, origin, client = db, registeredOnly = false) {
  const {rows} = await client.query(`SELECT b.store_id,b.branch,p.id,p.kind,p.revision,p.details,
    cardinality(p.photos) AS count ${published} ORDER BY p.kind,p.id`);
  // Registered stores have one public source in both preview and normal builds.
  const ids = new Set(rows.filter(row => row.kind==='store').map(row => Number(row.store_id)));
  const publicStore = ({id,visible,latitude,longitude,canStay}) => ({id,visible,latitude,longitude,canStay});
  if (registeredOnly) {
    return project(stores.filter(store=>ids.has(Number(store.id))).map(publicStore),rows,origin+'/api/registration-photo');
  }
  const pending = await client.query(`SELECT b.store_id FROM registration_branches b
    JOIN registration_profiles p USING(branch)
    WHERE p.kind='store' AND NOT (p.reviewed AND p.authorized)`);
  const blocked = new Set(pending.rows.map(row => row.store_id));
  return project(stores.filter(store => !blocked.has(Number(store.id)))
    .map(store => ids.has(Number(store.id)) ? publicStore(store) : store),rows,origin+'/api/registration-photo');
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
          image:photos[0] || '', gallery:photos.slice(1)
        });
      } else {
        const display = safe(data.display);
        if (!display) continue;
        result.team ||= [];
        result.team.push({id:profile.id,manager:profile.kind==='manager',display, position:safe(data.position), skills:safe(data.skills),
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
    const {rows} = await client.query(`SELECT p.id,'store' AS kind,
      COALESCE(p.details,jsonb_build_object('branch',b.branch,'address',s.address,'district',s.district,
        'area',s.area,'hours',s.business_hours,'intro',s.intro)) AS details,
      COALESCE(p.photos,'{}') AS photos,p.reviewed,p.authorized,p.revision
      FROM registration_branches b JOIN stores s ON s.id=b.store_id
      LEFT JOIN registration_profiles p ON p.branch=b.branch AND p.kind='store'
      WHERE b.store_id=$1`,[id]);
    return [200,rows];
  }
  const create = method==='POST';
  if (!create && method!=='PUT') return [405,{}];
  if (client===db) return db.transaction(tx=>manage(user,method,id,body,tx));
  if (!body?.details) return [400,{}];
  const {rows:[row]} = await client.query(create
    ? "SELECT branch FROM registration_branches WHERE store_id=$1"
    : "SELECT branch,details,photos FROM registration_profiles WHERE id=$1 AND kind='store'",[id]);
  if (!row) return [404,{}];
  const photos = body.photos === undefined ? row.photos || [] : body.photos;
  // Preserve legacy galleries during address-only edits. New uploads must be unique.
  const changed = create || !Array.isArray(photos) || photos.length!==row.photos.length || photos.some((src,i)=>src!==row.photos[i]);
  if (!Array.isArray(photos) || photos.length>12 || (changed && new Set(photos).size!==photos.length))
    return [400,{error:'请选用最多 12 张不同照片'}];
  try {
    for (const src of photos) require('./teachers').validatePhoto(src);
  } catch {
    return [400,{error:'请上传单张 4MB 以内的 JPEG 或 PNG'}];
  }
  const fields = ['district','address','phone','hours','area','skills','intro'];
  const details = create ? {branch:row.branch} : {...row.details};
  for (const key of fields) {
    const value = body.details?.[key];
    if (typeof value!=='string' || value.length>4000) return [400,{error:'请核对登记字段'}];
    details[key] = value.trim();
  }
  async function syncAddress() {
    if (!create && row.details.address === details.address) return;
    await client.query(`UPDATE stores s SET address=$1,latitude=NULL,longitude=NULL
      FROM registration_branches b WHERE b.store_id=s.id AND b.branch=$2
      AND (NOT $3::boolean OR s.address IS DISTINCT FROM $1)`,[details.address,row.branch,create]);
  }
  if (create) {
    const inserted = await client.query(`INSERT INTO registration_profiles
      (source_id,branch,kind,details,photos,editor,edited_at)
      VALUES ($1,$2,'store',$3,$4,$5,now()) ON CONFLICT DO NOTHING RETURNING id,revision`,
      ['local-store:'+id,row.branch,details,photos,user.id]);
    if (inserted.rowCount) await syncAddress();
    return inserted.rowCount ? [201,inserted.rows[0]] : [409,{error:'登记已存在，请刷新'}];
  }
  const updated = await client.query(`UPDATE registration_profiles SET details=$2,photos=$7,reviewed=$3,
    authorized=$4,revision=revision+1,editor=$5,edited_at=now()
    WHERE id=$1 AND revision=$6 RETURNING revision`,
    [id,details,!changed && body.reviewed===true,!changed && body.authorized===true,user.id,body.revision,photos]);
  if (updated.rowCount) await syncAddress();
  return updated.rowCount ? [200,updated.rows[0]] : [409,{error:'资料已更新，请重新打开'}];
}

async function servicePhone(value,client=db) {
  const phone = String(value || '').normalize('NFKC').replace(/[\s()-]/g,'');
  if (!/^\+?\d{7,15}$/.test(phone)) return '';
  const conflict = await client.query(`SELECT 1 FROM registration_profiles WHERE private_phone=$1
    UNION ALL SELECT 1 FROM backstage_accounts
    WHERE regexp_replace(phone,'[^0-9]','','g') IN ($1,'86'||$1,'0086'||$1) LIMIT 1`,
    [phone.replace(/^(?:\+86|0086|86)(?=1\d{10}$)/,'')]);
  return conflict.rowCount ? '' : phone;
}

module.exports = {catalog,photo,manage,servicePhone,project,decodePhoto};
