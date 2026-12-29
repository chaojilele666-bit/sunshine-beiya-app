// Build a local, separate WeChat preview directory. No upload or network calls.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

function isPrivateLanHttp(origin) {
  if (!/^http:\/\//.test(origin)) return false;
  try {
    const url = new URL(origin);
    if (url.origin !== origin || url.protocol !== 'http:' || !url.port) return false;
    const parts = url.hostname.split('.').map(Number);
    if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
    return parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168);
  } catch (error) {
    return false;
  }
}

function prepare(origin, out) {
  const httpsOrigin = /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(origin) &&
    new URL(origin).origin === origin;
  if ((!httpsOrigin && !isPrivateLanHttp(origin)) || origin === 'https://api.ygbyservice.com') {
    throw Error('Provide the dedicated acceptance HTTPS origin or private LAN HTTP origin, without a path');
  }
  const root = path.resolve(__dirname, '..');
  const dest = path.resolve(out);
  const rel = path.relative(root,dest);
  if (!(rel.startsWith('..'+path.sep) || path.isAbsolute(rel)) || fs.existsSync(dest)) {
    throw Error('Use a new directory outside this repository');
  }
  const files = execFileSync('git',['ls-files','-z','--','frontend/'],{cwd:root,encoding:'utf8'}).split('\0').filter(Boolean);
  fs.mkdirSync(dest);
  for (const file of files) {
    if (file.endsWith('project.private.config.json')) continue;
    const target = path.join(dest,file.slice('frontend/'.length));
    fs.mkdirSync(path.dirname(target),{recursive:true});
    fs.copyFileSync(path.join(root,file),target);
  }
  const config = path.join(dest,'config/network.js');
  const code = fs.readFileSync(config,'utf8');
  const pinned = code.replace("const HTTPS_ORIGIN = 'https://api.ygbyservice.com';","const HTTPS_ORIGIN = '"+origin+"';")
    .replace("  const src = value.trim();","  const src = value.trim();\n  if (src.startsWith(config.origin+'/')) return src;\n  if (/^https?:/i.test(src) && !src.startsWith(config.origin+'/')) return '';");
  if (pinned.includes('api.ygbyservice.com') || !pinned.includes(origin)) throw Error('Unexpected network config');
  fs.writeFileSync(config,pinned);
  const project = path.join(dest,'project.config.json');
  const data = JSON.parse(fs.readFileSync(project,'utf8').replace(/^\uFEFF/,''));
  data.projectname = 'V14-5188-preview-only';
  data.setting = {...data.setting,urlCheck:true};
  fs.writeFileSync(project,JSON.stringify(data,null,2));
  return dest;
}

if (require.main===module) console.log(prepare(process.argv[2],process.argv[3]));
module.exports=prepare;
