#!/usr/bin/env bash
# Switches the server to a build, migrates its database and restarts the
# backend. It ships inside each build and runs on the server from
# .github/workflows/build-release.yml as
#
#   ~/builds/<sha>/backend/deploy.sh <development|production> ~/builds/<sha>
#
# Both servers run pod-crm_pod.service, a systemd-managed podman pod (see
# https://github.com/mjbludwig/climate_risk_map_builder) with crm_db (postgres)
# and crm_backend (the binary in ~/climate-risk-map/backend). Migrations run in
# a throwaway container from the sqlx image that repo builds. Production also
# has container-gallant_mahavira.service, which runs `sqlx migrate run` when the
# pod starts.
#
# This script only ever restarts crm_backend. It never stops or restarts the
# pod or crm_db, and on production it won't even start them: the production
# database stays up through every deploy.
#
# The dev environment gets a deploy for every PR, and PRs can carry
# migrations that conflict with each other. So the dev database is rebuilt from
# this build's migrations on every deploy. That's the same empty-database state
# CI tests against, so a build that passed CI migrates cleanly no matter which
# PR was deployed before it.
set -euo pipefail

environment=$1
build_dir=$2

if [[ $environment != development && $environment != production ]]; then
  echo >&2 "usage: $0 <development|production> <build-dir>"
  exit 1
fi

POD_UNIT=pod-crm_pod.service
BACKEND_UNIT=container-crm_backend.service
DB_CONTAINER=crm_db
APP_LINK=$HOME/climate-risk-map

# One deploy at a time. If GitHub cancels a deploy job, its shell on the server
# can keep running for a while; the next deploy waits here for it to finish
# instead of migrating underneath it.
exec 9>"$HOME/.climate-risk-map-deploy.lock"
echo "Waiting for any other deploy to finish..."
flock --wait 1800 9

# Same container the server's own migration unit runs, but pointed at the
# build being deployed rather than at ~/climate-risk-map.
run_sqlx() {
  podman run --rm \
    -v "$build_dir/backend:/opt/climate-risk-map/backend:Z" \
    --tz=America/New_York \
    --env-file="$HOME/.env" \
    --pod=crm_pod \
    sqlx "$@"
}

db_running() {
  [[ $(podman container inspect --format '{{.State.Running}}' "$DB_CONTAINER" 2>/dev/null) == true ]]
}

if [[ $environment == production ]]; then
  if ! db_running; then
    echo >&2 "$DB_CONTAINER isn't running. Not starting the production database from a deploy; start it by hand and re-run this job."
    exit 1
  fi
  # Stop the backend before migrating, so the old build never runs against the
  # new schema and migrations don't have to be backward compatible. If a
  # migration fails, bring the old build back up: sqlx applies each migration
  # in a transaction, but earlier migrations in the same deploy stay applied.
  systemctl --user stop "$BACKEND_UNIT"
  if ! run_sqlx migrate run; then
    echo >&2 "Migration failed. Restarting the previous build."
    systemctl --user start "$BACKEND_UNIT"
    exit 1
  fi
  ln -snf "$build_dir" "$APP_LINK"
  systemctl --user start "$BACKEND_UNIT"
  exit 0
fi

# Development: bring the pod up if it's down (a no-op if it's running).
systemctl --user start "$POD_UNIT"

# Dropping the database fails while the backend holds connections to it.
systemctl --user stop "$BACKEND_UNIT"
ln -snf "$build_dir" "$APP_LINK"

# Postgres may still be starting if the pod was down.
for attempt in {1..30}; do
  if run_sqlx database reset -y; then
    break
  fi
  if ((attempt == 30)); then
    echo >&2 "Database reset failed after $attempt attempts."
    exit 1
  fi
  echo >&2 "Database reset failed (attempt $attempt of 30), retrying..."
  sleep 2
done

systemctl --user start "$BACKEND_UNIT"
