# Verification — Scoped Redis projection for permitted projects

## Baseline

- Starting revision: `30e64a831e3bea26f3a1d9adf479213e1a25ba77`.
- Worktree was clean before this task. No changes were made to the original checkout.
- DBngin MySQL 8.0.33 is running on port 3306. Redis server is installed locally; the repository CI already provisions Redis 7.4 for API tests.
- A local Redis process on `127.0.0.1:16379` was used for verification and stopped afterward. The disposable MySQL schema below was dropped after testing. No SQLite database, Docker container, or external provider was used.

## Results

- **TDD red:** before implementation, the new cache regression failed because the second request still queried Projects (`1 failed`, 8 assertions; expected 0 project-table reads, observed 2).
- **Focused cache proof:** `vendor/bin/phpunit tests/Feature/IdentityAccess/PermittedProjectListTest.php --filter='uses_scoped_redis_projection'` — passed, 1 test / 12 assertions. The second request used the projection, still queried live grants, and stopped returning the project immediately after the MySQL grant was revoked and its version advanced.
- **Identity Access feature suite:** `php artisan test --no-coverage tests/Feature/IdentityAccess` — passed, 41 tests / 167 assertions, including Redis-unavailable MySQL fallback.
- **Complete API suite:** `php artisan test --no-coverage` — passed, 430 tests / 3,552 assertions (duration 708.057s).
- **PHPStan:** `./vendor/bin/phpstan analyse app/Modules/IdentityAccess tests/Feature/IdentityAccess/PermittedProjectListTest.php --memory-limit=1G --no-progress` — passed, 0 errors.
- **Pint:** `./vendor/bin/pint --test app/Modules/IdentityAccess/Services/ListPermittedProjects.php app/Modules/IdentityAccess/Services/ScopedAccessGrantService.php app/Modules/IdentityAccess/Services/PermittedProjectListProjectionCache.php tests/Feature/IdentityAccess/PermittedProjectListTest.php` — passed.
- **Contract / integration validators:** `node scripts/validate-api-contracts.mjs`, `node scripts/validate-phase-integration.mjs`, and `node scripts/validate-api-route-openapi-coverage.mjs` — all passed.
- **Diff hygiene:** `git diff --check` — passed.
- **Database and Redis cleanup:** disposable schema `blueprint_authority_project_projection_20261028` dropped after tests; local Redis process stopped. No Docker was needed.

## Limits

- This slice covers only the existing permitted-project list. It does not complete PL-14's project/contract queues, all scope-specific invalidation, export, or grant/entitlement change consumers.
- No story is marked done. Owner end review remains open.
- This is a local feature-branch commit only; there is no push, merge, deployment, or external service activation.

## Current-branch full API re-verification — 2026-10-28

- **Scope:** one sequential full API run only on `feature/site-rfi-answer-inspection-link` at `5df33f83206efd47ef4bdced383e8aa750a1d6f7`. No product code, existing database, Docker container, SQLite database, provider, deployment, or remote state was changed.
- **Preflight:** DBngin MySQL at `127.0.0.1:3306` reported `8.0.33`; `SHOW DATABASES LIKE 'blueprint_authority_verify_20261028b'` returned no row before creation.
- **Run:** after creating only `blueprint_authority_verify_20261028b` with `utf8mb4` / `utf8mb4_unicode_ci`, ran once from `apps/api`: `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_verify_20261028b DB_USERNAME=root DB_PASSWORD='' php artisan test --no-coverage`.
- **Result:** exited `2` after `603195ms`: **439/440 tests passed, 3,687 assertions**. The only failure was `Tests\\Feature\\IdentityAccess\\PermittedProjectListTest::test_project_list_uses_scoped_redis_projection_but_rechecks_live_grants` at line 109, caused by `PhpRedisConnector` `Connection refused`. This is a local Redis-service availability failure in the existing PL-14 projection test; it is not a MySQL assertion or a product-code regression, and no second run or Redis process was started.
- **Cleanup:** ran `DROP DATABASE \`blueprint_authority_verify_20261028b\`` and then queried `INFORMATION_SCHEMA.SCHEMATA` for that exact name; the query returned no row. No other database was inspected, modified, or removed.

## Isolated Redis full-suite re-verification — 2026-10-28

- **Configuration audit:** `phpunit.xml` sets `CACHE_STORE=array`, but the failing regression explicitly invokes `Cache::store('redis')`. That named store reads `REDIS_HOST`, `REDIS_PORT`, and `REDIS_CACHE_DB` from `config/database.php` / `config/cache.php`. `redis-server` and `redis-cli` were installed (`Redis server v=8.6.3`); no listener occupied either `127.0.0.1:6379` or the selected spare `127.0.0.1:16381`.
- **Temporary service:** started only a local Redis server on `127.0.0.1:16381` in a `mktemp -d` directory, with `--save '' --appendonly no`; it returned `PONG`. Laravel used the temporary server's isolated indexes `REDIS_DB=14`, `REDIS_CACHE_DB=15`, and prefix `blueprint-authority-verify-20261028b-`.
- **Focused proof:** after confirming absence and creating only `blueprint_authority_redis_focus_20261028b`, ran `php artisan test tests/Feature/IdentityAccess/PermittedProjectListTest.php --filter=test_project_list_uses_scoped_redis_projection_but_rechecks_live_grants --no-coverage` with the explicit MySQL and Redis environment above. It passed **1/1 test, 12 assertions** in `4854ms`. That schema was dropped and verified absent; only temporary Redis databases 14 and 15 were flushed.
- **Complete API run:** after confirming absence and creating only `blueprint_authority_verify_redis_20261028b`, ran exactly one sequential `php artisan test --no-coverage` with the same explicit MySQL/Redis environment. It passed **440/440 tests, 3,699 assertions** in `720561ms` (exit `0`). The earlier Redis connection failure is therefore environment-only and superseded by this run.
- **Cleanup:** dropped `blueprint_authority_verify_redis_20261028b`; `INFORMATION_SCHEMA.SCHEMATA` returned no row for either schema created by this verification. Stopped only the temporary port-16381 Redis server with `shutdown nosave`, confirmed no listener, and removed its exact temporary directory. No Docker, SQLite, existing Redis service, existing application database, product code, provider, deployment, or remote state was touched.
