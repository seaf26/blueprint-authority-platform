#!/usr/bin/env bash
# Release the code in /opt/blueprint on the live server (Hostinger VPS).
#
# Run by the "Deploy" GitHub Action after it has copied a new commit into
# /opt/blueprint (owner decision 11 Dec 2026: every push to main goes live).
# Can also be run by hand on the server as the bpdeploy user:
#   bash /opt/blueprint/deploy/server/deploy.sh <release tag>
#
# Steps: build the images, back up, apply database changes (site in
# maintenance mode only while they run, and always switched back on exit),
# start the new version, check health.
# The settings file deploy/.env.production lives only on the server.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"
ENV_FILE=deploy/.env.production
TAG="${1:-$(date -u +%Y%m%d%H%M%S)}"
[ -f "$ENV_FILE" ] || { echo "Missing $ENV_FILE on the server." >&2; exit 1; }

bp() { docker compose --env-file "$ENV_FILE" -f deploy/docker-compose.production.yml "$@"; }

# Never leave the site in maintenance mode: if any step after "artisan down"
# fails, switch it off again on the way out (the flag lives on the shared
# storage volume, so a one-off container can clear it).
in_maintenance=0
leave_maintenance() {
  if [ "$in_maintenance" = 1 ]; then
    bp run --rm --user www-data api php artisan up >/dev/null 2>&1 || true
  fi
}
trap leave_maintenance EXIT

echo "== Release $TAG"
sed -i "s/^RELEASE_TAG=.*/RELEASE_TAG=$TAG/" "$ENV_FILE"

echo "== Build"
bp build

echo "== Database and cache"
bp up -d --wait mysql redis

pending="$(bp run --rm --user www-data api php artisan migrate:status 2>/dev/null | grep -c Pending || true)"
if [ "${pending:-0}" -gt 0 ]; then
  echo "== $pending database change(s): backup, then migrate"
  if bp ps --status running --services | grep -qx api; then
    deploy/backup/backup.sh
    bp exec -T --user www-data api php artisan down --retry=15 && in_maintenance=1 || true
  fi
  bp run --rm --user www-data api php artisan migrate --force
  # End maintenance before starting the new version: the API health check
  # answers 503 while in maintenance, so "up --wait" would never succeed.
  bp run --rm --user www-data api php artisan up
  in_maintenance=0
fi

echo "== Start"
bp up -d --wait --remove-orphans
bp exec -T --user www-data api php artisan up || true

echo "== Health"
curl -fsS "http://127.0.0.1:$(sed -n 's/^API_HTTP_PORT=//p' "$ENV_FILE")/api/v1/health" >/dev/null
curl -fsS -o /dev/null "http://127.0.0.1:$(sed -n 's/^WEB_HTTP_PORT=//p' "$ENV_FILE")/"
bp ps --format '{{.Service}}: {{.Status}}'

# Keep disk use in check: drop build cache and images no longer tagged.
docker image prune -f >/dev/null
docker builder prune -f --filter until=168h >/dev/null
echo "== Released $TAG"
