# Task 022 — local verification checkpoint

**Status:** implementation checkpoint for Seaf review; not Done. This slice replaces the default-deny project reference source with a Projects-owned MySQL model/repository adapter. It does not yet add project creation or any phase command.

## Evidence

- `cd apps/api && php artisan test tests/Feature/Projects/ProjectReadRuntimeTest.php` — passed, 2 tests / 7 assertions.
- `cd apps/api && php artisan test` — passed, 67 tests / 186 assertions. The first suite attempt exposed missing local Laravel cache/view directories; after creating the normal ignored runtime directories, the full rerun passed.
- `cd apps/api && ./vendor/bin/pint --test` — passed.
- `cd apps/api && ./vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- `cd contracts && node --input-type=module ...` — the Project schema compiled and a representative complete Project record validated with UUID formats enabled.
- `git diff --check` — passed.

## Incomplete check

- `cd contracts && npm test` was interrupted after 100 seconds. Node reported `Promise resolution is still pending but the event loop has already resolved` for `scripts/validate-contracts.test.mjs`; no contract files were changed in this task.
- `cd contracts && npm run validate` produced no output within the following 11 seconds and was stopped. The focused Project schema compile/validation above passed.

## Deliberate limits

- Project lifecycle and status values remain opaque; this task adds no status transition or creation command.
- `GET /api/v1/projects/{projectId}` still checks the current Identity grant before reading the Projects record and returns the same 404 for inaccessible/missing IDs.
- There is still no Design/Tender/Contracts/Site workflow route. The next required sources are Design appointments and exact-version Evidence; after those are authoritative, a Design command can use `CurrentActionExecutionGuard` safely.
