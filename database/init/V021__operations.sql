-- Internal business ledger. New tables only, no historical revenue inferred.
CREATE TABLE IF NOT EXISTS ops_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 demand_id integer NOT NULL REFERENCES demands(id),
 kind text NOT NULL CHECK(kind IN ('分配','转派','领取','退回','跨店调用','签单','收款')),
 actor_id integer NOT NULL REFERENCES user_accounts(id),
 target_id integer REFERENCES user_accounts(id),
 previous_id integer REFERENCES user_accounts(id),
 store_id integer REFERENCES stores(id),
 source_id integer REFERENCES stores(id),
 ayi_id integer REFERENCES ayis(id),
 happened_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ops_event_demand ON ops_events(demand_id,happened_at);
CREATE TABLE IF NOT EXISTS ops_deals (
 demand_id integer PRIMARY KEY REFERENCES demands(id),
 order_id integer UNIQUE NOT NULL REFERENCES orders(id),
 contract_no varchar(80) NOT NULL UNIQUE,
 service varchar(80) NOT NULL,
 closer_id integer NOT NULL REFERENCES user_accounts(id),
 store_id integer REFERENCES stores(id),
 actor_id integer NOT NULL REFERENCES user_accounts(id),
 signed_at timestamptz NOT NULL,
 amount numeric(12,2) NOT NULL CHECK(amount>0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_payments (
 id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 demand_id integer NOT NULL REFERENCES ops_deals(demand_id),
 actor_id integer NOT NULL REFERENCES user_accounts(id),
 request_id uuid UNIQUE NOT NULL,
 paid_at timestamptz NOT NULL,
 amount numeric(12,2) NOT NULL CHECK(amount>0),
 receipt bytea CHECK(octet_length(receipt)<=3145728),
 mime text CHECK(mime IN ('image/jpeg','image/png')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ops_payment_demand ON ops_payments(demand_id);
