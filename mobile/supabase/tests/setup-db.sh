#!/bin/bash
# Starts a throwaway copy of Supabase's Postgres (the same image Supabase
# runs) in Docker and applies every migration in order, from 0001.
#
#   mobile/supabase/tests/setup-db.sh        # container named hounddb
#   CONTAINER=other mobile/supabase/tests/setup-db.sh
#
# Then run the tests:  PSQL="docker exec -i hounddb psql -U postgres" mobile/supabase/tests/run.sh
set -euo pipefail
CONTAINER=${CONTAINER:-hounddb}
TAG=17.11.0.002
MIGRATIONS="$(cd "$(dirname "$0")/../migrations" && pwd)"

# The image, from Amazon's public registry first, then Docker Hub, each
# tried three times. Docker Hub limits anonymous pulls per address, and
# GitHub's runners share addresses, so a pull from there alone failed CI
# at random (Dec 2026: "429 Too Many Requests" and "authentication
# required" on two PRs at once, before any migration ran).
if [ -z "${IMAGE:-}" ]; then
  for candidate in "public.ecr.aws/supabase/postgres:$TAG" "supabase/postgres:$TAG"; do
    for n in 1 2 3; do
      if docker image inspect "$candidate" >/dev/null 2>&1 || docker pull -q "$candidate" >/dev/null 2>&1; then
        IMAGE=$candidate
        break 2
      fi
      echo "Pulling $candidate failed (try $n); waiting." >&2
      sleep $((n * 10))
    done
  done
  if [ -z "${IMAGE:-}" ]; then
    echo "Could not pull supabase/postgres:$TAG from either registry." >&2
    exit 1
  fi
fi
echo "Using $IMAGE" >&2

docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
docker run -d --name "$CONTAINER" -e POSTGRES_PASSWORD=postgres "$IMAGE" >/dev/null
for _ in $(seq 1 60); do
  docker exec "$CONTAINER" pg_isready -U postgres -h localhost >/dev/null 2>&1 && break
  sleep 2
done
sleep 5

# A real project's auth.users has columns that Supabase's sign-in service
# adds when it starts. This image alone doesn't run that service, so add
# the ones the migrations use.
docker exec "$CONTAINER" psql -U supabase_admin -d postgres -q -v ON_ERROR_STOP=1 -c "
  alter table auth.users
    add column if not exists banned_until timestamptz,
    add column if not exists is_anonymous boolean not null default false,
    add column if not exists deleted_at timestamptz,
    add column if not exists is_sso_user boolean not null default false;"

# Every migration needs its own number: staging's `supabase db push` keys
# them by it, so two files with the same number stop every staging deploy
# (Dec 2026: two 0390s held staging back two days). Give a second one a
# longer number that still sorts in place, like 03901.
dups=$(cd "$MIGRATIONS" && ls [0-9]*.sql | sed -n 's/^\([0-9]*\)_.*/\1/p' | sort | uniq -d)
if [ -n "$dups" ]; then
  echo "Two migrations share a number: $(cd "$MIGRATIONS" && for n in $dups; do ls ${n}_*.sql; done | tr '\n' ' ')"
  exit 1
fi

# Each file runs as one transaction, the way `supabase db push` applies it.
docker exec "$CONTAINER" mkdir -p /migrations
docker cp "$MIGRATIONS/." "$CONTAINER:/migrations/" >/dev/null
count=0
for f in $(cd "$MIGRATIONS" && ls [0-9]*.sql | sort); do
  if ! docker exec "$CONTAINER" psql -U postgres -q -1 -v ON_ERROR_STOP=1 -f "/migrations/$f" >/tmp/migration.log 2>&1; then
    echo "Migration $f failed:"
    grep -E "ERROR|LINE|CONTEXT" /tmp/migration.log | head -10
    exit 1
  fi
  count=$((count + 1))
done
echo "Applied $count migrations to a fresh database."

# The app reaches the database through Supabase's API, whose connections
# load pg-safeupdate: an UPDATE or DELETE without a WHERE is refused, even
# inside a function. The tests load it too, so they catch one (0155).
# Migrations themselves run without it, as in the SQL Editor.
docker exec "$CONTAINER" psql -U supabase_admin -d postgres -q -v ON_ERROR_STOP=1 \
  -c "alter role postgres set session_preload_libraries = 'safeupdate';"
