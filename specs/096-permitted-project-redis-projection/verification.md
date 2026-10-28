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
