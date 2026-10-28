# Task 040 — Verification

**Status:** implementation verified locally; Seaf review pending. No commit was created.

## Change
The Design dependency command now first applies its existing Identity Access policy (exact project, candidate permission, Project Director role, active Design appointment, Design phase/disciplines), then calls `CurrentActionExecutionGuard` with the current action and exact project/company scope. The service runs its existing transactional dependency, command receipt, audit, and outbox writes only inside the guard's allowed callback. A denied or missing current action grant maps to the existing masked `PROJECT_NOT_FOUND` response.

## Evidence

- TDD regression: before implementation, `vendor/bin/phpunit tests/Feature/Design/DesignDependencyTest.php --filter grant_revoked_after_design_precheck` failed because the command returned 201 after the test revoked the grant during the initial Design authorization lookup.
- Focused after implementation: `vendor/bin/phpunit tests/Feature/Design/DesignDependencyTest.php` — passed, 9 tests / 44 assertions.
- Full API suite: `php artisan test` — passed, 128 tests / 529 assertions.
- `vendor/bin/pint --test` — passed.
- `vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- `node scripts/validate-design.mjs` — passed.
- `node scripts/validate-contracts.mjs` — passed across the registered contract suites.
- `node scripts/lint-openapi.mjs` — passed across 9 public documents; one pre-existing warning remains for the public health GET response missing a documented 4xx response.
- `php artisan route:list --path=design/dependencies` — passed; GET and POST endpoints are registered.
- `git diff --check` and `git diff --no-index --check /dev/null <new-file>` — no whitespace diagnostics for the task files.

## Limits
PHPUnit is configured to use SQLite (`apps/api/phpunit.xml`). MySQL integration and concurrency behavior are not verified. OpenAPI lint ran with Node.js 20.20.2 although this repository's runbook specifies Node 22; it passed with the tool's Node 20 deprecation warning. The central action guard is now connected to this Design write command only; the other Design actions and Tender, Contracts, Site, and Payments/Closeout still require their own implementation and verified action paths. This task does not finish Design or PL-03.
