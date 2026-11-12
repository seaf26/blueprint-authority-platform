# Task 025 — local verification checkpoint

**Status:** implementation checkpoint for owner review; not Done. No commit, push, merge, or deployment was made.

## Implemented

- Added `POST /api/v1/projects/{projectId}/design/drawings` for draft registration.
- Requires current `design.drawing.register` grant, active consultant appointment matching the grant role, and an active account assignment to the requested project discipline. Missing grant/appointment is masked as 404; missing discipline assignment returns 403.
- Accepts the five approved discipline codes. Project drawing numbers are normalized case-insensitively and protected by a MySQL unique index.
- An identical `command_id` and payload returns the original result. Reusing the command ID with changed data is rejected.
- Creates the drawing, Design audit entry, and closed event-envelope v2 outbox message in one database transaction.
- Added the matching Design OpenAPI operation and request/response shapes.

## Checks

- TDD red observed: tests first failed because the assignment table/runtime did not exist.
- Focused: `cd apps/api && php artisan test tests/Feature/Design/DesignDrawingRegistrationTest.php` — 8 tests / 38 assertions passed.
- Full API suite: `cd apps/api && php artisan test` — 81 tests / 248 assertions passed.
- `cd apps/api && ./vendor/bin/pint --test` — passed.
- `cd apps/api && ./vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- `cd contracts && node scripts/validate-design.mjs` — passed.
- `cd contracts && npm run lint:openapi` — passed for 9 documents. One existing warning remains in `openapi/v1.yaml`: health has no 4xx response.
- `git diff --check` — passed.

The API tests use isolated SQLite. MySQL concurrency and migration behavior were not exercised because no disposable MySQL service was configured.

## Remaining gaps

- Discipline assignment rows are currently populated only by trusted setup/data paths; there is no authorized setup or reassignment endpoint. Until BA-D01 assignment setup exists, the registration endpoint denies users without an active row.
- BA-D02 AC3 now has source implementation: project prefix is nullable/unset by default; configured mismatch is an advisory warning and does not block registration. Regression sources added, not executed; runtime, contract, and bilingual browser verification remain pending.
- No drawing listing/detail endpoint or web screen exists.
- No revision upload/ingestion path exists. Task 024 provides exact metadata lookup only; no provider has been activated to establish real object-version IDs/checksums or bytes.
- No signatures, review, comment, CEO, freeze, tender, or other Design workflow command is implemented by this task.

## Next

Implement the Design discipline register and assignment setup from BA-D01 using the approved delegation rules, then connect drawing-list presentation. Keep revision ingestion blocked on the selected evidence source/provider contract; do not expose a route that pretends metadata is a file upload.
