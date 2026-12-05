#!/usr/bin/env bash
# Shared helpers for backup.sh and restore.sh. Not run on its own.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ENV_FILE="${ENV_FILE:-$REPO_ROOT/deploy/.env.production}"
COMPOSE_FILE="$REPO_ROOT/deploy/docker-compose.production.yml"

log() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

[ -f "$ENV_FILE" ] || die "settings file not found: $ENV_FILE"

# Read one KEY=value line from the settings file without executing the file.
setting() {
    local value
    value="$(sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1)"
    value="${value%\"}"; value="${value#\"}"
    printf '%s' "$value"
}

compose() {
    docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" "$@"
}
