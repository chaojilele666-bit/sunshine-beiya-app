CREATE TABLE IF NOT EXISTS registration_branches (
  branch text PRIMARY KEY,
  store_id integer UNIQUE NOT NULL REFERENCES stores(id)
);

CREATE TABLE IF NOT EXISTS registration_profiles (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  source_id text UNIQUE NOT NULL,
  branch text NOT NULL REFERENCES registration_branches(branch),
  kind text NOT NULL CHECK (kind IN ('store','manager','teacher')),
  private_phone text UNIQUE,
  account_id integer REFERENCES backstage_accounts(id) ON DELETE SET NULL,
  details jsonb NOT NULL,
  photos text[] NOT NULL,
  reviewed boolean NOT NULL DEFAULT false,
  authorized boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1,
  editor integer,
  edited_at timestamptz,
  CHECK ((kind='store') = (private_phone IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS one_registration_per_store
  ON registration_profiles(branch) WHERE kind='store';
