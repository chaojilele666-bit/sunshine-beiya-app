ALTER TABLE registration_profiles ADD COLUMN IF NOT EXISTS listed boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS teacher_employee ON registration_profiles(account_id)
  WHERE kind <> 'store';

CREATE TABLE IF NOT EXISTS teacher_intents (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  teacher_id integer NOT NULL REFERENCES registration_profiles(id),
  store_id integer NOT NULL REFERENCES stores(id),
  customer_id integer NOT NULL REFERENCES user_accounts(id),
  demand_id integer UNIQUE REFERENCES demands(id),
  display_name text NOT NULL,
  branch text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE VIEW published_teachers AS
SELECT p.id, b.store_id, p.branch, p.details->>'display' AS display_name
FROM registration_profiles p
JOIN registration_branches b USING(branch)
JOIN stores s ON s.id=b.store_id
WHERE p.kind <> 'store' AND p.listed AND p.authorized AND p.reviewed AND s.visible
  AND cardinality(p.photos)>0 AND nullif(trim(p.details->>'display'),'') IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM registration_profiles m WHERE m.branch=p.branch
    AND m.kind='store' AND NOT (m.reviewed AND m.authorized));
