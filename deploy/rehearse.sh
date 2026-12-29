#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
: "${REHEARSAL_SNAPSHOT:?path to approved local pre-V030 dump}"
: "${RELEASE_PORT:?unused local port}"
prefix="v13-rehearsal-$$"
tmp=$(mktemp -d)
trap 'docker rm -f "$prefix-app" "$prefix-db" >/dev/null 2>&1 || true; docker network rm "$prefix" >/dev/null 2>&1 || true' EXIT
trap 'exit 1' HUP INT TERM
docker network create --internal "$prefix" >/dev/null
export RELEASE_DB_CONTAINER="$prefix-db" RELEASE_DB_USER=postgres RELEASE_DATABASE="v13_rehearsal_$$"
wire_path() { if command -v cygpath >/dev/null 2>&1; then cygpath -am "$1"; else printf '%s\n' "$1"; fi; }
export MSYS_NO_PATHCONV=1
docker run -d --name "$RELEASE_DB_CONTAINER" --network "$prefix" \
  -e POSTGRES_PASSWORD=local-rehearsal-only postgres:16 >/dev/null
tries=0
until docker exec "$RELEASE_DB_CONTAINER" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1; do
  tries=$((tries+1)); [ "$tries" -lt 30 ]; sleep 1
done
docker exec "$RELEASE_DB_CONTAINER" createdb -U postgres "$RELEASE_DATABASE"
docker exec -i "$RELEASE_DB_CONTAINER" pg_restore -U postgres -d "$RELEASE_DATABASE" --no-owner --no-acl --exit-on-error -1 < "$REHEARSAL_SNAPSHOT"
sh deploy/migrate-v030.sh "$tmp/pre-v030.dump"
# V14 reads reviewed registrations and authorized portraits on the first catalog request.
for migration in database/init/V031__registration_profiles.sql database/init/V032__teacher_management.sql database/init/V033__ayi_public_profile.sql; do
  docker exec -i "$RELEASE_DB_CONTAINER" psql -X -1 -v ON_ERROR_STOP=1 \
    -U "$RELEASE_DB_USER" -d "$RELEASE_DATABASE" -f - < "$migration"
done
mkdir "$tmp/uploads"
printf 'DATABASE_URL=postgresql://postgres:local-rehearsal-only@%s:5432/%s\n' "$RELEASE_DB_CONTAINER" "$RELEASE_DATABASE" > "$tmp/candidate.env"
export RELEASE_NETWORK="$prefix" RELEASE_CONTAINER="$prefix-app"
export RELEASE_ENV_FILE="$(wire_path "$tmp/candidate.env")" RELEASE_UPLOADS="$(wire_path "$tmp/uploads")"
sh deploy/candidate.sh
sh deploy/health.sh "$RELEASE_CONTAINER"
sh deploy/rollback.sh proxy-restored
docker exec "$RELEASE_DB_CONTAINER" createdb -U postgres "${RELEASE_DATABASE}_rollback"
docker exec -i "$RELEASE_DB_CONTAINER" pg_restore -U postgres -d "${RELEASE_DATABASE}_rollback" --exit-on-error -1 < "$tmp/pre-v030.dump"
q="SELECT to_regclass('public.ops_aftercare') IS NULL AND to_regclass('public.registration_profiles') IS NULL AND to_regclass('public.ayi_review_links') IS NULL"
[ "$(docker exec "$RELEASE_DB_CONTAINER" psql -XAt -U postgres -d "${RELEASE_DATABASE}_rollback" -c "$q" | tr -d '\r')" = t ]
echo "Rehearsal completed; local backup retained at $tmp/pre-v030.dump"
