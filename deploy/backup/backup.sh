#!/usr/bin/env bash
# Back up the Blueprint Authority database and private evidence files.
#
# Usage (on the server, from anywhere):
#   deploy/backup/backup.sh
#   ENV_FILE=/path/to/.env.production deploy/backup/backup.sh
#
# Creates  $BACKUP_DIR/<UTC time>/
#   database.sql.gz   MySQL dump (consistent snapshot, --single-transaction)
#   storage.tar.gz    storage/app (private evidence) + OAuth signing keys
#   manifest.txt      what, when, which release
#   SHA256SUMS        checksums, checked again by restore.sh
# and updates $BACKUP_DIR/LAST_SUCCESS (watched by monitoring).
#
# The database is dumped first, then the files. Evidence files are never
# changed after upload, so every file the dump refers to is in the archive.
#
# Not included on purpose: the settings file and its secrets (APP_KEY,
# TENDER_FINANCIAL_ENVELOPE_KEY, ...). Keep those in the password manager.
# Without APP_KEY and the tender key, parts of a restored backup are unreadable.
set -euo pipefail
umask 077

# shellcheck source=lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

BACKUP_DIR="$(setting BACKUP_DIR)"; BACKUP_DIR="${BACKUP_DIR:-/var/backups/blueprint}"
KEEP_DAYS="$(setting BACKUP_KEEP_DAYS)"; KEEP_DAYS="${KEEP_DAYS:-14}"
OFFSITE_COMMAND="$(setting BACKUP_OFFSITE_COMMAND)"
RELEASE_TAG="$(setting RELEASE_TAG)"

mkdir -p "$BACKUP_DIR"

# Only one backup at a time.
command -v flock >/dev/null || die "flock is required (package util-linux)"
exec 9>"$BACKUP_DIR/.lock"
flock -n 9 || die "another backup is still running"

stamp="$(date -u +%Y%m%dT%H%M%SZ)"
work="$BACKUP_DIR/.partial-$stamp"
final="$BACKUP_DIR/$stamp"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work"

log "backup $stamp started"

# 1. Database. Credentials are read inside the MySQL container from its own
#    environment, so no password appears on this server's command line.
compose exec -T mysql sh -c '
    MYSQL_PWD="$MYSQL_PASSWORD" exec mysqldump \
        --user="$MYSQL_USER" \
        --single-transaction --quick --routines --triggers --events \
        --hex-blob --no-tablespaces --default-character-set=utf8mb4 \
        "$MYSQL_DATABASE"' \
    | gzip -9 > "$work/database.sql.gz"
gzip -t "$work/database.sql.gz"
zcat "$work/database.sql.gz" | tail -n 1 | grep -q "Dump completed" \
    || die "database dump is incomplete"
log "database dump ok ($(du -h "$work/database.sql.gz" | cut -f1))"

# 2. Private evidence files and OAuth signing keys from the private-storage volume.
compose exec -T api sh -c '
    cd /var/www/api/storage
    set -- app
    for key in oauth-private.key oauth-public.key; do
        [ -f "$key" ] && set -- "$@" "$key"
    done
    exec tar -czf - "$@"' > "$work/storage.tar.gz"
gzip -t "$work/storage.tar.gz"
log "storage archive ok ($(du -h "$work/storage.tar.gz" | cut -f1))"

# 3. Manifest and checksums.
{
    echo "created_utc=$stamp"
    echo "release_tag=${RELEASE_TAG:-unknown}"
    echo "git_commit=$(git -C "$REPO_ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
    echo "evidence_files=$(tar -tzf - < "$work/storage.tar.gz" | grep -c '^app/private/.*[^/]$' || true)"
} > "$work/manifest.txt"
( cd "$work" && sha256sum database.sql.gz storage.tar.gz manifest.txt > SHA256SUMS )

mv "$work" "$final"
trap - EXIT
date -u +%Y-%m-%dT%H:%M:%SZ > "$BACKUP_DIR/LAST_SUCCESS"
log "backup saved to $final"

# 4. Off-site copy (owner choice; see deploy/.env.production.example).
if [ -n "$OFFSITE_COMMAND" ]; then
    log "running off-site copy"
    sh -c "$OFFSITE_COMMAND" offsite "$final" || die "off-site copy failed for $final"
    log "off-site copy ok"
else
    log "WARNING: BACKUP_OFFSITE_COMMAND is empty; this backup exists only on this server"
fi

# 5. Remove local backups older than BACKUP_KEEP_DAYS.
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20*Z' -mtime +"$KEEP_DAYS" -print \
    | while read -r old; do rm -rf "$old"; log "removed old backup $old"; done

log "backup $stamp finished"
