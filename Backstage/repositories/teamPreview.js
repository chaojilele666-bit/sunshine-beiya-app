const {randomBytes} = require('node:crypto');
const db = require('../db');
const auth = require('./authRepository');
const acl = require('../accessControl');
const registrations = require('./registrations');

const grants = new Map();
function remember(key, grant) {
  grants.set(key,grant);
  setTimeout(()=>grants.delete(key),Math.max(0,grant.expires-Date.now())).unref();
}
const random = () => randomBytes(24).toString('hex');
const eligible = user => user && acl.canonicalRole(user.role)==='boss' &&
  !user.mustChangePassword && user.accountStatus==='active';

function enabled() {
  const config = db.getDatabaseSummary();
  return !config.usesDatabaseUrl && config.database==='sunshine_beiya_ops_acceptance' &&
    config.host==='sunshine-beiya-postgres';
}

function issue(user, bearer) {
  if (!enabled() || !eligible(user) || !bearer) return null;
  for (const [key,grant] of grants) {
    if (grant.userId===user.id || grant.expires<=Date.now()) grants.delete(key);
  }
  const code = randomBytes(8).toString('hex');
  remember(code,{bearer,userId:user.id,expires:Date.now()+120000,exchange:true});
  return code;
}

async function access(key, exchange=false) {
  const grant = grants.get(key);
  if (!enabled() || !grant || grant.exchange!==exchange) return null;
  if (exchange || grant.expires<=Date.now()) grants.delete(key);
  if (grant.expires<=Date.now()) return null;
  const user = await auth.getUserByToken(grant.bearer);
  if (!eligible(user) || user.id!==grant.userId || grant.expires<=Date.now()) {
    grants.delete(key);
    return null;
  }
  if (!exchange) return grant;
  const token = random();
  const expires = Date.now()+900000;
  remember(token,{...grant,exchange:false,expires});
  return {token,expires};
}

async function catalog() {
  const {rows:stores} = await db.query(`SELECT s.id,b.branch AS name,s.address,s.district,s.area,
    s.business_hours AS "businessHours",s.latitude,s.longitude,s.intro,s.tags,s.can_stay AS "canStay"
    FROM registration_branches b JOIN stores s ON s.id=b.store_id ORDER BY s.id`);
  const {rows} = await db.query(`SELECT b.store_id,b.branch,p.id,p.kind,p.revision,p.details,
    cardinality(p.photos) AS count FROM registration_profiles p JOIN registration_branches b USING(branch)
    ORDER BY p.kind,p.id`);
  return registrations.project(stores,rows,'/api/team-preview/photo');
}

async function photo(id,index,revision) {
  const {rows:[row]} = await db.query('SELECT photos[$2] AS photo FROM registration_profiles WHERE id=$1 AND revision=$3',[id,index,revision]);
  return registrations.decodePhoto(row?.photo);
}

module.exports = {enabled,issue,access,catalog,photo};
