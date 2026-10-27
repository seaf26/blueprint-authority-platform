# Task 026 — verification checkpoint

**Status:** implemented locally; awaiting owner review. This is a partial BA-D01 foundation, not completion of D-01 or the Design phase.

## What changed

- Added `GET /api/v1/projects/{projectId}/design/disciplines`.
- The route checks the current project-scoped `design.workspace.read` grant and matching active Design appointment through Identity & Access. Unauthorized or unavailable projects return the same `PROJECT_NOT_FOUND` response.
- Returns the approved canonical five disciplines and seven MEP subdisciplines from `contracts/schemas/design-discipline.schema.json`.
- Marks the returned data as `kind: catalog`; it does not create or imply project-specific lead assignments, lifecycle statuses, dependency records, or configured rows.
- Added the operation to the Design OpenAPI candidate.

## Evidence

- TDD red: the new access tests failed before the route/controller existed.
- Focused Design tests: `cd apps/api && php artisan test tests/Feature/Design/DesignDrawingRegistrationTest.php` — 12 tests / 55 assertions passed.
- Full API suite: `cd apps/api && php artisan test` — 85 tests / 265 assertions passed.
- `cd apps/api && ./vendor/bin/pint --test` — passed.
- `cd apps/api && ./vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- `cd contracts && node scripts/validate-design.mjs` — passed.
- `cd contracts && npm run lint:openapi` — passed for 9 public documents. Existing warnings: `openapi/v1.yaml` has no 4xx response on health; Redocly notes the local Node.js 20 runtime is deprecated.
- `git diff --check` — passed.
- Tests use SQLite; MySQL migration/concurrency behavior is not established by this checkpoint.

## Remaining BA-D01 work

- No project-specific discipline register with assigned leads/statuses exists.
- No MEP child configuration is persisted under a project.
- No coordination dependency record, authorized create/close command, or durable resolution history exists.
- The approved role matrix names the Consultant Project Director as the configurator, but the exact permission identifier(s) and lead-assignment write authority are not present in the Identity permission catalogue. Do not infer lead authority from user grants, appointments, or drawing assignments.
- The Design web screen is not connected to this endpoint.

## Next

Specify the exact Design permission identifiers and lead-assignment authority against the approved role matrix, then implement project-specific register and dependency commands. Keep this slice local and pending Seaf's review.
