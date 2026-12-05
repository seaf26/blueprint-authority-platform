#!/bin/sh
# Start-up steps shared by the api, queue and scheduler containers.
# It never runs migrations and never creates keys: those are deliberate steps in
# docs/go-live-runbook.md.
set -eu

cd /var/www/api

as_app_user() {
    if [ "$(id -u)" = "0" ]; then
        setpriv --reuid=www-data --regid=www-data --init-groups -- "$@"
    else
        "$@"
    fi
}

# The storage volume may be older than this image: make sure the folders exist.
mkdir -p storage/app/private storage/app/public storage/framework/cache/data \
         storage/framework/sessions storage/framework/views storage/logs bootstrap/cache 2>/dev/null || true
if [ "$(id -u)" = "0" ]; then
    chown www-data:www-data storage storage/app storage/app/private storage/app/public \
        storage/framework storage/framework/cache storage/framework/cache/data \
        storage/framework/sessions storage/framework/views storage/logs bootstrap/cache
fi

# Refuse to start with settings that would make production unsafe.
fail() { echo "blueprint-entrypoint: $1" >&2; exit 1; }
[ -n "${APP_KEY:-}" ] || fail "APP_KEY is not set (see deploy/.env.production.example)."
[ "${APP_DEBUG:-false}" = "false" ] || fail "APP_DEBUG must be false in production."
[ "${DB_TIMEZONE:-+00:00}" = "+00:00" ] || fail "DB_TIMEZONE must be +00:00 (the API stores UTC)."

# Settings come from the container environment, so cache them on every start.
# Only the web-facing api container compiles routes and views; the queue worker
# and scheduler just need settings and events.
if [ "${1:-}" = "supervisord" ]; then
    as_app_user php artisan optimize --no-ansi
else
    as_app_user php artisan config:cache --no-ansi
    as_app_user php artisan event:cache --no-ansi
fi

exec "$@"
