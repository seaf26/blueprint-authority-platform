# Task 032 — Verification checkpoint

**Status:** local implementation ready for owner review; not accepted or Done.

## Implemented

- Added `GET /api/v1/projects/{projectId}/design/drawings` behind `auth:api`.
- Rechecks `design.workspace.read` and the current project/appointment rules per request; inaccessible projects are returned as 404.
- Queries only the selected project and orders by normalized drawing number, then ID.
- Returns registration metadata only. It includes no revision references, file URLs, checksums, storage metadata, or file availability claims.
- Added a candidate OpenAPI operation marked as such because the accepted Design contract does not define a list operation. Owner review is still required before treating it as an approved contract.

## Checks

- TDD red observed: before the route was added the focused tests received 405 because the path only supported POST; after implementation, the complete Design drawing registration/list test file passed (15 tests / 68 assertions).
- Full API suite: 116 tests / 430 assertions passed.
- PHPStan: passed, 0 errors.
- Pint: passed.
- `node contracts/scripts/validate-design.mjs`: passed.
- `npm run lint:openapi`: passed across 9 documents; one existing warning remains for the public health operation lacking a 4xx response.
- `git diff --check`: passed.

API tests use isolated SQLite. No disposable MySQL instance was configured, so MySQL query and migration behavior was not verified in this slice.

## Limits and next

- The endpoint is unaccepted and still needs owner review as an API contract addition.
- Drawing registration has no revisions, file ingestion, or viewing support yet.
- Next: connect the adopted dashboard shell to this endpoint through the server-side BFF; keep evidence upload/view work separate until provider and access decisions are configured.
