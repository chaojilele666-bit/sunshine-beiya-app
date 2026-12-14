'use strict';

// Read-only. Never log response bodies, environment values or credentials.
const { getNetworkConfig } = require('../../frontend/config/network');
const project = require('../../frontend/project.config.json');
const origin = getNetworkConfig({}).origin;

function check(value, description) {
  if (!value) throw new Error(description);
}

async function get(base, path) {
  const response = await fetch(base + path, { redirect: 'manual', signal: AbortSignal.timeout(12000) });
  check(response.status === 200, `${path} HTTP ${response.status}`);
  check((response.headers.get('content-type') || '').includes('application/json'), `${path} 返回格式异常`);
  return response.json();
}

async function probe(base) {
  const health = await get(base, '/api/health/database');
  check(health.ok && health.source === 'postgres' && health.result?.ok === 1 && !health.database, '数据库健康检查失败');
  const data = await get(base, '/api/miniprogram');
  check(data.source === 'postgres' && !data.databaseUnavailable, '数据源异常');
  check(['ayis', 'demands', 'stores', 'banners', 'serviceModules'].every((k) => Array.isArray(data[k])), '目录不完整');
  const privateKeys = ['phone', 'customerName', 'address', 'customerPhone', 'familyInfo', 'followNote',
    'consultant', 'idCardImage', 'healthCertImage', 'skillCertImage', 'createdByAccountId', 'currentOwnerAccountId'];
  check(![...data.ayis, ...data.demands].some((row) => privateKeys.some((k) => Object.hasOwn(row, k))), '公开目录含内部字段');
  check(data.serviceModules.some((s) => s.moduleType === 'service' && s.title), '未配置服务类型');
  for (const row of [...data.stores, ...data.banners, ...data.serviceModules, data.companyProfile || {}]) {
    for (const key of ['image', 'iconImage', 'managerImage', 'companyLogo']) {
      check(!/^http:\/\//i.test(row[key] || ''), '仍有 HTTP 图片');
    }
  }
  console.log('通过数据库、服务类型、公开字段和图片协议检查');
}

async function serverCheck() {
  const db = require('../db');
  try {
    const result = await db.query(`SELECT
      to_regclass('public.notification_deliveries') IS NOT NULL AND
      EXISTS (SELECT FROM pg_index WHERE indexrelid=to_regclass('public.applications_one_per_account_demand')
              AND indisunique AND indisvalid) AND
      EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND
              table_name='applications' AND column_name='applicant_account_id') AS ready`);
    check(result.rows[0].ready, '请核对 V018、V019 迁移');
    check(process.env.PUBLIC_ORIGIN === origin, 'PUBLIC_ORIGIN 与小程序不匹配');
    check(process.env.WECHAT_MINIPROGRAM_APPID === project.appid && process.env.WECHAT_MINIPROGRAM_SECRET,
      '微信 AppID 不匹配或尚未配置登录凭据');
    console.log('通过本机迁移及微信配置存在性检查，仍需真机验证');
  } finally {
    await db.closePool();
  }
}

async function main(args) {
  check(/^wx[a-f0-9]{16}$/i.test(project.appid) && project.setting.urlCheck === true, '请检查 AppID 和域名校验');
  check(new URL(origin).origin === origin && origin.startsWith('https://'), '正式地址格式有误');
  check(args.length <= 1 && args.every((v) => ['--local', '--server'].includes(v)), '可选参数为 --local 或 --server');
  if (args.includes('--server')) return serverCheck();
  const base = args.includes('--local') ? `http://127.0.0.1:${Number(process.env.PORT || 5177)}` : origin;
  return probe(base);
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    const code = error.cause?.code || error.code;
    console.error('检查未通过', code || (error instanceof TypeError || error instanceof SyntaxError ? '网络或响应格式异常' : error.message));
    process.exitCode = 1;
  });
}
module.exports = { probe, serverCheck };
