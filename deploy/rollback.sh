#!/bin/sh
set -eu
: "${RELEASE_CONTAINER:?candidate container name}"
[ "${1:-}" = proxy-restored ] || { echo 'Restore and verify previous proxy upstream first' >&2; exit 1; }
[ "$(docker inspect -f '{{index .Config.Labels "ygby.release"}}' "$RELEASE_CONTAINER")" = candidate ]
docker stop "$RELEASE_CONTAINER" >/dev/null
echo 'Candidate stopped. Database and uploads retained.'
