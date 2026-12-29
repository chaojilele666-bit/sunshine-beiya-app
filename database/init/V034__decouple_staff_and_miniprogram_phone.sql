SET client_encoding = 'UTF8';

-- 员工账号与小程序业务账号是两个独立身份域。同一手机号可以分别对应
-- 员工账号和小程序客户/阿姨账号，但每个身份域内的手机号仍保持唯一。
-- 不修改任何账号资料，不建立跨域账号关联。
ALTER TABLE user_accounts DROP CONSTRAINT IF EXISTS user_accounts_phone_unique;
DROP INDEX IF EXISTS idx_user_accounts_verified_phone_unique;

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_accounts_staff_phone_unique
  ON user_accounts(phone)
  WHERE phone IS NOT NULL AND phone <> ''
    AND role IN ('operator', 'boss', 'management', 'store_manager', 'store_staff');

CREATE UNIQUE INDEX IF NOT EXISTS idx_user_accounts_miniprogram_phone_unique
  ON user_accounts(phone)
  WHERE phone IS NOT NULL AND phone <> ''
    AND role IN ('customer', 'ayi');
