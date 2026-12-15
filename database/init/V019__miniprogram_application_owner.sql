-- Old staff-entered applications have no verified account owner.
ALTER TABLE applications
  ADD COLUMN IF NOT EXISTS applicant_account_id integer REFERENCES user_accounts(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS applications_one_per_account_demand
  ON applications (applicant_account_id, demand_id)
  WHERE applicant_account_id IS NOT NULL AND demand_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_appointments_creator
  ON appointments (created_by_account_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_demands_creator
  ON demands (created_by_account_id, created_at DESC);
