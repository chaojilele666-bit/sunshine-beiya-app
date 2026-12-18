#!/bin/sh
set -eu

: "${RELEASE_IMAGE:?set immutable release image tag}"
: "${RELEASE_CONTAINER:?set a new candidate container name}"
: "${RELEASE_NETWORK:?set private Docker network}"
: "${RELEASE_ENV_FILE:?set external env file path}"
: "${RELEASE_UPLOADS:?set absolute uploads directory}"
: "${RELEASE_PORT:?set unused loopback port}"

test -d "$RELEASE_UPLOADS"
test -f "$RELEASE_ENV_FILE"
docker network inspect "$RELEASE_NETWORK" >/dev/null
if docker container inspect "$RELEASE_CONTAINER" >/dev/null 2>&1; then
  echo "Candidate name already in use" >&2
  exit 1
fi
if [ "${1:-}" = rollback ]; then
  echo "Use rollback.sh after restoring the previous proxy upstream" >&2
  exit 1
fi
container=$(docker run -d --name "$RELEASE_CONTAINER" --label ygby.release=candidate \
  --network "$RELEASE_NETWORK" --restart unless-stopped \
  --env-file "$RELEASE_ENV_FILE" -e PORT=8080 -e HOST=0.0.0.0 \
  -e ALLOW_QA_ACCOUNTS=false -e NOTIFICATION_SCHEDULER_ENABLED=false -e FOLLOW_UP_OVERDUE_MINUTES= \
  -p "127.0.0.1:$RELEASE_PORT:8080" \
  --mount "type=bind,src=$RELEASE_UPLOADS,dst=/app/public/uploads" "$RELEASE_IMAGE")
trap 'docker stop "$container" >/dev/null 2>&1 || true' EXIT
trap 'exit 1' HUP INT TERM
attempt=0
until sh "$(dirname "$0")/health.sh" "$container"; do
  attempt=$((attempt+1))
  [ "$attempt" -lt 20 ] || exit 1
  sleep 2
done
trap - EXIT HUP INT TERM
echo "Candidate healthy on localhost:$RELEASE_PORT; existing proxy upstream unchanged"
