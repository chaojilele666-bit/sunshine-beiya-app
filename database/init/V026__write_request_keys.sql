CREATE TABLE IF NOT EXISTS write_request_keys (
  account_id integer NOT NULL REFERENCES user_accounts(id) ON DELETE CASCADE,
  operation text NOT NULL,
  request_key uuid NOT NULL,
  fingerprint char(64) NOT NULL,
  result_id integer,
  PRIMARY KEY (account_id, operation, request_key)
);
