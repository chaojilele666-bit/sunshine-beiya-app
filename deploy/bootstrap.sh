#!/bin/sh
# Sourced by the official PostgreSQL image on first start of its own empty volume only.
(
  set -eu
  : "${APP_DB_PASSWORD:?missing runtime database password}"
  schema=$(mktemp)
  trap 'rm -f "$schema"' EXIT
  sh /release/clean-schema.sh /release/migrations > "$schema"
  cat >> "$schema" <<'SQL'
\getenv runtime_pass APP_DB_PASSWORD
CREATE ROLE sunshine_runtime LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD :'runtime_pass';
GRANT USAGE ON SCHEMA public TO sunshine_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO sunshine_runtime;
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO sunshine_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO sunshine_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO sunshine_runtime;
SQL
  psql -X -q -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$POSTGRES_DB" -f "$schema"
)
