# syntax=docker/dockerfile:1.7
#
# Production image for the Laravel API (apps/api).
# Build from the repository root:
#   docker build -f deploy/api/Dockerfile -t blueprint-authority-api .
#
# One image, three roles (see deploy/docker-compose.production.yml):
#   api        nginx + php-fpm under supervisord (default command)
#   queue      php artisan queue:work
#   scheduler  php artisan schedule:work
#
# Before go-live, pin each base image below to its digest (image@sha256:...),
# as docker-compose.foundation.yml already does for MySQL and Redis.

ARG PHP_IMAGE=php:8.3-fpm-bookworm
ARG COMPOSER_IMAGE=composer:2

FROM ${COMPOSER_IMAGE} AS composer-bin

# ---------------------------------------------------------------------------
# Base: PHP 8.3 with the extensions the API needs.
# ---------------------------------------------------------------------------
FROM ${PHP_IMAGE} AS base

RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
        nginx supervisor curl unzip ca-certificates tini \
        libicu-dev libzip-dev; \
    docker-php-ext-install -j"$(nproc)" pdo_mysql intl bcmath opcache pcntl zip; \
    pecl install redis; \
    docker-php-ext-enable redis; \
    apt-get purge -y --auto-remove libicu-dev libzip-dev; \
    apt-get install -y --no-install-recommends libicu72 libzip4; \
    rm -rf /var/lib/apt/lists/* /tmp/pear; \
    rm -f /etc/nginx/sites-enabled/default

COPY deploy/api/php.ini /usr/local/etc/php/conf.d/zz-blueprint.ini
COPY deploy/api/php-fpm.conf /usr/local/etc/php-fpm.d/zz-blueprint.conf
COPY deploy/api/nginx.conf /etc/nginx/nginx.conf
COPY deploy/api/supervisord.conf /etc/supervisor/conf.d/blueprint.conf
COPY deploy/api/entrypoint.sh /usr/local/bin/blueprint-entrypoint
COPY deploy/api/healthcheck-deps.php /usr/local/bin/healthcheck-deps.php
RUN chmod 0755 /usr/local/bin/blueprint-entrypoint

WORKDIR /var/www/api

# ---------------------------------------------------------------------------
# Vendor: production Composer dependencies only, from the locked file.
# ---------------------------------------------------------------------------
FROM base AS vendor
COPY --from=composer-bin /usr/bin/composer /usr/bin/composer
COPY apps/api/composer.json apps/api/composer.lock ./
RUN composer install \
        --no-dev --no-interaction --no-progress --no-scripts \
        --prefer-dist --no-autoloader

# ---------------------------------------------------------------------------
# Runtime
# ---------------------------------------------------------------------------
FROM base AS runtime
COPY --from=composer-bin /usr/bin/composer /usr/bin/composer
COPY --from=vendor /var/www/api/vendor ./vendor
COPY apps/api/ ./

RUN set -eux; \
    rm -f .env storage/*.key; \
    rm -rf storage/logs/* storage/framework/cache/data/* storage/framework/sessions/* \
           storage/framework/views/* bootstrap/cache/*.php tests; \
    # bootstrap/cache is not copied into the image (dockerignore) but package:discover writes to it.
    mkdir -p bootstrap/cache; \
    composer dump-autoload --no-dev --optimize --classmap-authoritative --no-interaction; \
    php artisan package:discover --ansi; \
    rm /usr/bin/composer; \
    mkdir -p storage/app/private storage/app/public storage/framework/cache/data \
             storage/framework/sessions storage/framework/views storage/logs bootstrap/cache; \
    chown -R www-data:www-data storage bootstrap/cache; \
    chmod -R ug+rwX,o-rwx storage bootstrap/cache

ENV APP_ENV=production \
    APP_DEBUG=false \
    LOG_CHANNEL=stderr

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
    CMD curl -fsS http://127.0.0.1:8080/api/v1/health || exit 1

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/blueprint-entrypoint"]
CMD ["supervisord", "-n", "-c", "/etc/supervisor/supervisord.conf"]
