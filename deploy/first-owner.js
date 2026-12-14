'use strict';

// Server-only bootstrap. Run via setup.py with the running API's stdin, never an HTTP endpoint.
const db = require('./db');
const auth = require('./repositories/authRepository');
const bcrypt = require('bcryptjs');

async function createFirstOwner({ phone, password }) {
  if (!/^1[3-9]\d{9}$/.test(phone) || typeof password !== 'string' || password.length < 12 ||
      Buffer.byteLength(password) > 72 || password.includes(phone) ||
      !/[A-Za-z]/.test(password) || !/\d/.test(password) || /[\r\n\0]/.test(password)) {
    throw new Error('FORMAT');
  }
  const hash = await bcrypt.hash(password, 12);
  await db.transaction(async (client) => {
    await client.query('LOCK TABLE user_accounts, backstage_accounts IN SHARE ROW EXCLUSIVE MODE');
    const staff = await client.query(`SELECT 1 FROM user_accounts
      WHERE role IN ('boss','management','operator','store_manager','store_staff')
      UNION ALL SELECT 1 FROM backstage_accounts LIMIT 1`);
    if (staff.rowCount) throw new Error('EXISTS');
    const profile = await client.query(
      `INSERT INTO backstage_accounts (name,phone,role,entry,status,organization_type,
        account_status,must_change_password,password_changed_at)
        VALUES ('负责人',$1,'boss','backstage','active','headquarters','active',false,now()) RETURNING id`, [phone]
    );
    const result = await client.query(
      `INSERT INTO user_accounts (username,phone,role,password_hash,related_profile_type,related_profile_id,
        status,must_change_password,password_changed_at)
        VALUES ($1,$1,'boss',$2,'backstage_accounts',$3,'active',false,now()) RETURNING id`,
      [phone, hash, String(profile.rows[0].id)]
    );
    await auth.writeAuthAudit(client, { id: result.rows[0].id, username: 'local-setup', role: 'boss' },
      'bootstrap_first_owner', { source: 'private-console' });
  });
}

async function main() {
  if (process.stdin.isTTY) throw new Error('FORMAT');
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
    if (input.length > 2048) throw new Error('FORMAT');
  }
  await createFirstOwner(JSON.parse(input));
  console.log('已创建首位管理端负责人。仅可从私有入口登录。');
}

main().catch((error) => {
  console.error(error.message === 'EXISTS' ? '库中已有后台人员，已停止。' : '未完成初始化，请检查输入格式和数据库状态。');
  process.exitCode = 1;
}).finally(() => db.closePool());
