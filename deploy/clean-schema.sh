#!/bin/sh
# Render a fresh V11 database, never apply this output to an existing database.
set -eu
dir=${1:-database/init}
export LC_ALL=C
count=0
for sql in "$dir"/V[0-9][0-9][0-9]__*.sql; do
  count=$((count+1))
  version=$(printf 'V%03d' "$count")
  [ -f "$sql" ] || exit 1
  case "${sql##*/}" in "$version"__*) ;; *) exit 1 ;; esac
  case "$version" in
    V001) stop='INSERT INTO customers (' ;;
    V002) stop='INSERT INTO company_info (' ;;
    V004) stop='UPDATE stores' ;;
    *) stop='' ;;
  esac
  if [ -n "$stop" ]; then
    awk -v stop="$stop" 'index($0,stop)==1 {found=1; exit} {print} END {if (!found) exit 1}' "$sql"
  else
    cat "$sql"
  fi
  printf '\n'
done
[ "$count" = 19 ] || exit 1
cat <<'SQL'
-- Until the operator verifies business information in the private console.
UPDATE company_profile SET customer_service_phone='', address='', business_hours='' WHERE id=1;
DO $$
BEGIN
  IF EXISTS (SELECT FROM customers) OR EXISTS (SELECT FROM housekeepers)
    OR EXISTS (SELECT FROM service_orders) OR EXISTS (SELECT FROM demands)
    OR EXISTS (SELECT FROM ayis) OR EXISTS (SELECT FROM user_accounts)
    OR EXISTS (SELECT FROM orders) OR EXISTS (SELECT FROM appointments)
    OR EXISTS (SELECT FROM applications) OR EXISTS (SELECT FROM stores)
    OR NOT EXISTS (SELECT FROM service_modules WHERE module_type='service' AND visible)
    THEN RAISE EXCEPTION 'Unexpected initial business records or missing catalog'; END IF;
END $$;
SQL
