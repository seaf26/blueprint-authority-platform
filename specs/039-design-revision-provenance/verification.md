# Task 039 verification — Design revision Evidence provenance

## Implemented locally

- Added nullable `evidence_uploader_actor_id` and `evidence_uploaded_at` columns to Design revisions. Legacy revisions remain nullable; no unverified backfill was attempted.
- On exact FileVersion binding, Design snapshots the uploader actor and server-recorded time returned by the project/company/reservation-scoped Controlled Evidence repository in the same transaction as the revision and its audit/outbox change.
- The existing project and discipline scoped revision-history read returns the snapshot. Pending reservations return null provenance. The dashboard displays the uploader's customer-account ID and upload time; it does not resolve Identity display names or deliver, open, or download files.
- Updated the candidate OpenAPI response schema and the server-side dashboard allowlist. Evidence references, object locators, checksums, and bytes are not exposed.

## Evidence

- Red/green: the API test failed before implementation because the uploader field was null, then passed after provenance persistence and projection were added.
- `php artisan test`: passed, 125 tests / 519 assertions (SQLite).
- `vendor/bin/phpstan analyse --no-progress`: passed, 0 errors.
- `vendor/bin/pint --test`: passed.
- Dashboard foundation tests: passed, 21 tests.
- Scoped dashboard data test: passed, 13 tests.
- `npm run typecheck`: passed.
- `npm run build`: passed; includes `/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions`.
- `npm run validate`: passed, all contract fixtures coherent.
- `npm run lint:openapi`: passed for all 9 public contract documents, with one existing warning that the health operation has no 4XX response.
- Biome check of the changed dashboard data, declaration, page, and test files: passed.
- `git diff --check`: passed.

## Not verified / review limits

- Tests ran on SQLite. MySQL migration/column behavior and production timezone handling were not exercised.
- No authenticated browser/API session was available in this workcopy, so the rendered uploader/time row has not been checked against a seeded MySQL environment.
- The API shape remains a local review candidate. The larger Design freeze workflow and actual file upload/viewing remain incomplete.
- No commit, push, merge, deployment, provider activation, or real payment was performed.
