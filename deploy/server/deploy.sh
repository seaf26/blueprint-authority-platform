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

# Owner request 16 Dec 2026 (faster deploys): print how long each step takes.
started=$SECONDS
step() { echo "== $* (at $((SECONDS - started))s)"; }

# Read the previous release tag before it is overwritten.
previous_tag="$(sed -n 's/^RELEASE_TAG=//p' "$ENV_FILE")"

step "Release $TAG"
sed -i "s/^RELEASE_TAG=.*/RELEASE_TAG=$TAG/" "$ENV_FILE"

# Rebuild only the image whose files changed. Each image's input files are
# fingerprinted; when a fingerprint matches the last release, that release's
# image is reused under the new tag instead of being built again.
STATE_DIR="${HOME}/.blueprint-deploy"
mkdir -p "$STATE_DIR"
fingerprint() {
  { find "$@" -type f -not -path '*/node_modules/*' -not -path '*/vendor/*' -print0 \
      | sort -z | xargs -0 sha256sum; sha256sum deploy/docker-compose.production.yml; } \
    | sha256sum | cut -d' ' -f1
}
env_fingerprint="$(grep -v '^RELEASE_TAG=' "$ENV_FILE" | sha256sum | cut -d' ' -f1)"
web_print="$(fingerprint apps/web deploy/web)-$env_fingerprint"
api_print="$(fingerprint apps/api deploy/api)-$env_fingerprint"

to_build=()
reuse_or_build() { # service image fingerprint
  local service="$1" image="$2" print="$3"
  if [ -n "$previous_tag" ] && [ "$(cat "$STATE_DIR/$service.print" 2>/dev/null)" = "$print" ] \
    && docker image inspect "$image:$previous_tag" >/dev/null 2>&1; then
    echo "   $service unchanged: reusing $image:$previous_tag"
    docker tag "$image:$previous_tag" "$image:$TAG"
  else
    to_build+=("$service")
  fi
}
reuse_or_build web blueprint-authority-web "$web_print"
reuse_or_build api blueprint-authority-api "$api_print"

if [ "${#to_build[@]}" -gt 0 ]; then
  step "Build ${to_build[*]}"
  bp build "${to_build[@]}"
fi

step "Database and cache"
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

step "Start"
bp up -d --wait --remove-orphans
bp exec -T --user www-data api php artisan up || true

step "Health"
curl -fsS "http://127.0.0.1:$(sed -n 's/^API_HTTP_PORT=//p' "$ENV_FILE")/api/v1/health" >/dev/null
curl -fsS -o /dev/null "http://127.0.0.1:$(sed -n 's/^WEB_HTTP_PORT=//p' "$ENV_FILE")/"
bp ps --format '{{.Service}}: {{.Status}}'

# Keep disk use in check: drop build cache and images no longer tagged.
docker image prune -f >/dev/null
# Keep the five newest release images of each kind (rollback room) and drop older ones.
for image in blueprint-authority-web blueprint-authority-api; do
  docker image ls "$image" --format '{{.CreatedAt}}\t{{.Repository}}:{{.Tag}}' | sort -r | cut -f2 \
    | grep -v ":$TAG\$" | tail -n +5 | xargs -r docker image rm >/dev/null 2>&1 || true
done
docker builder prune -f --filter until=168h >/dev/null
# Remember what this release was built from, only once it is live and healthy.
printf '%s' "$web_print" > "$STATE_DIR/web.print"
printf '%s' "$api_print" > "$STATE_DIR/api.print"
step "Released $TAG"
