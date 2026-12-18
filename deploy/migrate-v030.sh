#!/bin/sh
set -eu
: "${RELEASE_DB_CONTAINER:?database container}"
: "${RELEASE_DATABASE:?database name}"
: "${RELEASE_DB_USER:?database user}"
case "$RELEASE_DATABASE" in v13_rehearsal_*) ;; *) echo 'This migration runner is rehearsal-only' >&2; exit 1;; esac
sh "$(dirname "$0")/backup.sh" "${1:?new backup filename}"
docker exec -i "$RELEASE_DB_CONTAINER" psql -X -1 -v ON_ERROR_STOP=1 \
  -U "$RELEASE_DB_USER" -d "$RELEASE_DATABASE" -f - \
  < "$(dirname "$0")/../database/init/V030__operations_aftercare.sql"
