#!/usr/bin/env bash
set -euo pipefail

# Run the same service tests and coverage checks as CI against disposable databases.
root_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
cd "$root_dir"
postgres_image='postgres:16-alpine@sha256:f2f98726820d0342055351c6e9d36e705f5bfffb3dd53ff556325114b08afb6d'
container_id=''
cleanup() {
  status=$?
  trap - EXIT
  if [[ -n "$container_id" ]]; then
    docker stop --time 5 "$container_id" >/dev/null || true
  fi
  exit "$status"
}
trap cleanup EXIT

container_id="$(docker run --detach --rm \
  --label chatapp.purpose=ci-tests \
  --publish 127.0.0.1::5432 \
  --env POSTGRES_PASSWORD=ci-local-only \
  "$postgres_image")"

ready=false
for _ in {1..30}; do
  if docker exec "$container_id" pg_isready -U postgres >/dev/null 2>&1; then
    ready=true
    break
  fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  printf 'The disposable PostgreSQL server did not become ready.\n' >&2
  exit 1
fi

docker exec "$container_id" createdb -U postgres auth_test
docker exec "$container_id" createdb -U postgres messages_test
endpoint="$(docker port "$container_id" 5432/tcp)"
port="${endpoint##*:}"
[[ "$port" =~ ^[0-9]+$ ]] || { printf 'Invalid PostgreSQL port.\n' >&2; exit 1; }

export AUTH_TEST_DATABASE_URL="postgresql://postgres:ci-local-only@127.0.0.1:${port}/auth_test"
export MESSAGES_TEST_DATABASE_URL="postgresql://postgres:ci-local-only@127.0.0.1:${port}/messages_test"
export CI=true NODE_ENV=test
node .github/workflows/scripts/ci.mjs tests
