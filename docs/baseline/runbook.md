# Foundation runbook

All commands run from the repository root unless stated otherwise. Use synthetic configuration only. The web lockfile requires Node 22 or later; make the local Node 22 installation active before web commands.

```sh
composer install --working-dir=apps/api
composer validate --strict --working-dir=apps/api
composer audit --locked --working-dir=apps/api
export PATH="/opt/homebrew/opt/node@22/bin:$PATH"
npm ci --ignore-scripts --no-audit --prefix apps/web
npm audit --audit-level=moderate --prefix apps/web
npm ci --ignore-scripts --no-audit --prefix contracts
npm audit --audit-level=moderate --prefix contracts
node contracts/scripts/validate-contracts.mjs
node --test contracts/scripts/validate-contracts.test.mjs
composer run --working-dir=apps/api format:check
composer run --working-dir=apps/api analyse
composer run --working-dir=apps/api test
npm run lint --prefix apps/web
npm run typecheck --prefix apps/web
NEXT_TELEMETRY_DISABLED=1 npm run build --prefix apps/web
```

For a disposable local MySQL/Redis check, copy `apps/api/.env.example` to a private ignored `.env` only if no `.env` exists. The following `artisan` commands run from `apps/api`:

```sh
docker compose -p blueprint-foundation -f docker-compose.foundation.yml up -d mysql redis
docker compose -p blueprint-foundation -f docker-compose.foundation.yml exec -T mysql mysqladmin ping -h localhost -uroot
cd apps/api
APP_ENV=testing DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_test DB_USERNAME=root DB_PASSWORD= DB_HOST=127.0.0.1 DB_PORT=33306 CACHE_STORE=redis QUEUE_CONNECTION=redis REDIS_HOST=127.0.0.1 REDIS_PORT=36379 php artisan migrate --force
APP_ENV=testing DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_test DB_USERNAME=root DB_PASSWORD= DB_HOST=127.0.0.1 DB_PORT=33306 CACHE_STORE=redis QUEUE_CONNECTION=redis REDIS_HOST=127.0.0.1 REDIS_PORT=36379 php artisan test --testsuite=Feature
APP_ENV=testing DB_CONNECTION=mysql DB_DATABASE=blueprint_authority_test DB_USERNAME=root DB_PASSWORD= DB_HOST=127.0.0.1 DB_PORT=33306 CACHE_STORE=redis QUEUE_CONNECTION=redis REDIS_HOST=127.0.0.1 REDIS_PORT=36379 php artisan queue:work redis --once --stop-when-empty
cd ../..
docker compose -p blueprint-foundation -f docker-compose.foundation.yml down -v
```

The empty-queue worker command verifies startup only; enqueue a harmless synthetic job and observe its effect before claiming queue processing. Start `php artisan serve --no-reload --host=127.0.0.1 --port=18080` from `apps/api` with the same database variables, then check `curl -fsS http://127.0.0.1:18080/api/v1/health` and terminate the listener. Laravel's reload mode filters most shell variables when `.env` exists; `--no-reload` preserves explicit smoke-test overrides. CI workflow definitions do not prove hosted CI is configured or passing.
