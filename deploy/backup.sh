#!/bin/sh
set -eu
umask 077
: "${RELEASE_DB_CONTAINER:?database container}"
: "${RELEASE_DATABASE:?database name}"
: "${RELEASE_DB_USER:?database user}"
target=${1:?new backup filename}
test ! -e "$target"
set -C
docker exec "$RELEASE_DB_CONTAINER" pg_dump -U "$RELEASE_DB_USER" -d "$RELEASE_DATABASE" -Fc > "$target"
docker exec -i "$RELEASE_DB_CONTAINER" pg_restore --exit-on-error -f /dev/null < "$target"
sha256sum "$target"
