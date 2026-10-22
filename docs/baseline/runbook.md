# Foundation runbook

All commands run from the repository root unless stated otherwise. Use synthetic configuration only. The web lockfile requires Node 22 or later; make the local Node 22 installation active before web commands.

```sh
composer install --working-dir=apps/api
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
npm ci --prefix apps/web
node contracts/scripts/validate-contracts.mjs
composer run --working-dir=apps/api format:check
composer run --working-dir=apps/api analyse
composer run --working-dir=apps/api test
npm run lint --prefix apps/web
npm run typecheck --prefix apps/web
npm run build --prefix apps/web
```

For a disposable local MySQL/Redis check, copy `apps/api/.env.example` to a private ignored `.env`, then run:

```sh
docker compose -p blueprint-foundation -f docker-compose.foundation.yml up -d mysql redis
docker compose -p blueprint-foundation -f docker-compose.foundation.yml exec -T mysql mysqladmin ping -h localhost -uroot
APP_ENV=testing DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_test DB_USERNAME=root DB_PASSWORD= DB_HOST=127.0.0.1 DB_PORT=33306 CACHE_STORE=redis QUEUE_CONNECTION=redis REDIS_HOST=127.0.0.1 REDIS_PORT=36379 php apps/api/artisan test --testsuite=Feature
APP_ENV=testing DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_test DB_USERNAME=root DB_PASSWORD= DB_HOST=127.0.0.1 DB_PORT=33306 CACHE_STORE=redis QUEUE_CONNECTION=redis REDIS_HOST=127.0.0.1 REDIS_PORT=36379 php apps/api/artisan queue:work redis --once --stop-when-empty
docker compose -p blueprint-foundation -f docker-compose.foundation.yml down -v
```

The API health endpoint can be checked with `php apps/api/artisan serve --host=127.0.0.1 --port=18080` and `curl -fsS http://127.0.0.1:18080/api/v1/health`; terminate the local listener after the check. CI workflow definitions do not prove hosted CI is configured or passing.
