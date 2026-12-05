#!/usr/bin/env bash
# Restore a backup made by backup.sh. THIS REPLACES the database and the
# private evidence files of the stack named in the settings file.
#
# Usage:
#   deploy/backup/restore.sh /var/backups/blueprint/20270101T021500Z
#
# Practise on a separate test stack first (deploy/backup/restore-test.md):
#   ENV_FILE=deploy/.env.restore-test deploy/backup/restore.sh <backup folder>
#
# It asks you to type the stack name before changing anything.
# Set RESTORE_CONFIRM=<stack name> to run it without the question.
set -euo pipefail

# shellcheck source=lib.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

src="${1:-}"
[ -n "$src" ] && [ -d "$src" ] || die "usage: restore.sh <backup folder>"
src="$(cd "$src" && pwd)"
for f in database.sql.gz storage.tar.gz manifest.txt SHA256SUMS; do
    [ -f "$src/$f" ] || die "missing $f in $src"
done

project="$(setting COMPOSE_PROJECT_NAME)"; project="${project:-blueprint}"

log "checking backup files"
( cd "$src" && sha256sum -c --quiet SHA256SUMS ) || die "checksums do not match; backup is damaged"
gzip -t "$src/database.sql.gz"
gzip -t "$src/storage.tar.gz"
cat "$src/manifest.txt"

echo
echo "This will REPLACE the database and evidence files of stack: $project"
echo "Settings file: $ENV_FILE"
if [ "${RESTORE_CONFIRM:-}" != "$project" ]; then
    read -r -p "Type the stack name ($project) to continue: " answer
    [ "$answer" = "$project" ] || die "not confirmed; nothing changed"
fi

log "stopping web, api, queue and scheduler"
compose stop web api queue scheduler 2>/dev/null || true

log "starting database and redis"
compose up -d --wait mysql redis

log "recreating the database"
compose exec -T mysql sh -c '
    MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "
        DROP DATABASE IF EXISTS \`$MYSQL_DATABASE\`;
        CREATE DATABASE \`$MYSQL_DATABASE\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
        GRANT ALL PRIVILEGES ON \`$MYSQL_DATABASE\`.* TO \`$MYSQL_USER\`@\`%\`;"'

log "loading the database dump"
zcat "$src/database.sql.gz" | compose exec -T mysql sh -c \
    'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql -uroot --default-character-set=utf8mb4 "$MYSQL_DATABASE"'

log "restoring evidence files and OAuth keys"
compose run --rm -T --no-deps --entrypoint sh api -c '
    set -e
    cd /var/www/api/storage
    rm -rf app
    tar -xzf -
    chown -R www-data:www-data app
    for key in oauth-private.key oauth-public.key; do
        if [ -f "$key" ]; then chown www-data:www-data "$key"; chmod 600 "$key"; fi
    done' < "$src/storage.tar.gz"

# Cached views and queued jobs belong to the state being replaced.
log "clearing cache and queued jobs in redis"
compose exec -T redis redis-cli FLUSHALL >/dev/null

log "starting the full stack"
compose up -d --wait

log "restore finished. Now:"
log "  1. If this release is newer than the backup, run: php artisan migrate --force (runbook step 5)"
log "  2. Follow the checks in deploy/backup/restore-test.md (section 'Check the result')"
