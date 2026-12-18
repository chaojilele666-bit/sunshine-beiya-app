ALTER TABLE company_profile
  ADD COLUMN IF NOT EXISTS company_logo text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS default_city varchar(80) NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_account_id integer PRIMARY KEY REFERENCES user_accounts(id) ON DELETE CASCADE,
  allow_in_app boolean NOT NULL DEFAULT true,
  allow_wechat_subscription boolean NOT NULL DEFAULT true,
  disabled_types text[] NOT NULL DEFAULT ARRAY[]::text[],
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Older V018-only installations lack the V014 constraints.
UPDATE notifications n SET recipient_role = u.role
FROM user_accounts u
WHERE n.recipient_role IS NULL AND n.recipient_user_id = u.id;
ALTER TABLE notifications ALTER COLUMN recipient_role SET NOT NULL;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_recipient_role_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_recipient_role_check
  CHECK (recipient_role IN ('customer', 'ayi', 'operator', 'boss', 'management', 'store_manager', 'store_staff'));
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_read_at_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_read_at_check
  CHECK (is_read OR read_at IS NULL);

ALTER TABLE notification_deliveries DROP CONSTRAINT IF EXISTS notification_deliveries_channel_check;
ALTER TABLE notification_deliveries ADD CONSTRAINT notification_deliveries_channel_check
  CHECK (channel IN ('in_app', 'wechat_subscription', 'backstage'));
ALTER TABLE notification_deliveries DROP CONSTRAINT IF EXISTS notification_deliveries_status_check;
ALTER TABLE notification_deliveries ADD CONSTRAINT notification_deliveries_status_check
  CHECK (status IN ('pending', 'sent', 'failed', 'skipped', 'config_missing'));
CREATE UNIQUE INDEX IF NOT EXISTS notification_deliveries_notification_channel_unique
  ON notification_deliveries(notification_id, channel);

DROP TRIGGER IF EXISTS notification_preferences_set_updated_at ON notification_preferences;
CREATE TRIGGER notification_preferences_set_updated_at
BEFORE UPDATE ON notification_preferences
FOR EACH ROW EXECUTE FUNCTION set_updated_at();
