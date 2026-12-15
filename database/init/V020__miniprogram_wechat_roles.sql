CREATE UNIQUE INDEX IF NOT EXISTS user_accounts_id_role_unique ON user_accounts(id, role);

CREATE TABLE IF NOT EXISTS miniprogram_wechat_roles (
  openid text NOT NULL CHECK (openid <> ''),
  role varchar(30) NOT NULL CHECK (role IN ('customer', 'ayi')),
  account_id integer NOT NULL UNIQUE,
  PRIMARY KEY (openid, role),
  FOREIGN KEY (account_id, role) REFERENCES user_accounts(id, role) ON DELETE CASCADE
);

INSERT INTO miniprogram_wechat_roles (openid, role, account_id)
SELECT wechat_openid, role, id FROM user_accounts
WHERE role IN ('customer', 'ayi') AND NULLIF(wechat_openid, '') IS NOT NULL
ON CONFLICT DO NOTHING;
