# Foundation runbook

All commands run from the repository root unless stated otherwise. Use synthetic configuration only. The web lockfile requires Node 22 or later; make the local Node 22 installation active before web commands.

### Local Site acceptance preview

From `apps/api`, set a private `SITE_PREVIEW_PASSWORD` without placing it in shell history (for example, read it with `read -s` and export it). Run `php artisan site:preview-seed --accounts-only` to create `preview.consultant@example.test`, `preview.contractor@example.test`, `preview.qs@example.test`, `preview.resident-engineer@example.test`, and `preview.owner-finance@example.test`, their customer-account links and narrowly scoped grants, and the synthetic Consultant company. The QS, Resident Engineer, and Owner Finance accounts are separate identities; no IPC or payment records are created for them. It refreshes the password only for those deterministic preview identities and a linked Owner identity that has a `.test` email and preview name; mismatched identities fail closed. This mode reads the expected local project/contract to scope the grants, but does not change the Contract or insert Site workflow records. Run `php artisan site:preview-seed` without the option only when the full local workflow-fixture setup is intended; that mode also creates Site workflow records and sets the synthetic Contract's `site_activation` to `Available` with its Site handover reference. It does not create submitted inspection requests: those submissions require immutable evidence pins owned by each exact request, and the preview seeder does not emulate file uploads or submission-service actions. Both modes accept writes only with `APP_ENV=local` and the loopback MySQL database `blueprint_authority_platform_local`. The handover fixture has no signature records; no handover signatures are created or emulated, and any workflow requiring the complete signed handover remains unavailable. The command does not enable or configure browser authentication. Unset the password variable when finished. These commands are for the local preview database only; do not point them at staging or production.

For temporary quick sign-in buttons on the v2 web login page, run the web app with `next dev` and place the following in the ignored `apps/web/.env.local` file. Use your own private value in place of the placeholder, with at least 16 characters; set it to the same value used for `SITE_PREVIEW_PASSWORD` before seeding the synthetic accounts. To expose the Owner button, also set `LOCAL_PREVIEW_OWNER_EMAIL` to the synthetic Owner login email linked to the local preview Owner account. Do not commit the local file.

```dotenv
LOCAL_PREVIEW_LOGIN_ENABLED=true
LOCAL_PREVIEW_LOGIN_PASSWORD=<your-private-local-preview-password>
# Optional; only a synthetic .test email linked to the local preview Owner account is accepted.
LOCAL_PREVIEW_OWNER_EMAIL=<synthetic-owner-email>
```

The buttons and route are enabled only when `NODE_ENV=development`, the flag is exactly `true`, the password is configured, and both the browser and API hosts are local (`localhost`, loopback, or a Herd `.test` domain). Consultant, Contractor, QS, Resident Engineer, and Owner Finance are seeded by the accounts-only command. The Owner button appears only when its synthetic `.test` login email is configured and linked to the preview Owner account. The local-only seeder refreshes the password on those verified synthetic preview logins; it never resets an unrelated user password.

To disable the shortcut immediately, remove `LOCAL_PREVIEW_LOGIN_ENABLED` or set it to `false`, then restart the web dev server. When local preview is no longer needed, remove the preview button, same-origin preview-login route, credential helper and locale copy, then clear the local preview-login environment values. Normal email/password login remains available.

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
