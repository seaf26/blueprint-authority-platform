# Task 044 verification — Design transmittal draft and issue

## D-05 issued transmittal immutability follow-up — 2026-11-12 (source update; not run)

- The API previously committed an immutable exact revision snapshot through the issue service, but the issued `design_transmittals` row had no persistence guard against later direct updates or deletion. A new database trigger pair now rejects both operations once a row is `sent`; draft updates and receipt records in their separate tables remain unaffected.
- `DesignTransmittalTest::test_document_controller_uploads_transmittal_owned_cover_letter_and_issues_immutable_numbered_package` now maps denied snapshot mutation and deletion after issue, preserving the existing exact-version issue and replay assertions. Tests, migration checks, Pint, and PHPStan are deferred to the coordinated bulk pass.

**State:** Local implementation verified; user review pending. No commit, push, merge, or deployment.

## Implemented behavior

- A current Design Document Controller can create a draft from a nonempty set of exact project revisions. The service derives the sender from the current account and the Owner recipient from the project record.
- Cover letters are uploaded through Controlled Evidence as private FileVersions owned by the exact transmittal draft and business version. The browser receives no storage locator, object version, checksum, or URL.
- Issue rechecks the current project grant, Design appointment, role, and required discipline scopes. It locks the draft and revisions, confirms every included revision and exact file version still match the draft snapshot, verifies original evidence ownership, then records a project-scoped `BA-TR` number.
- The sent state, exact revision snapshot, audit, issue-command receipt, workflow event, and notification request are committed in the same database transaction. A notification request is stored in the outbox; no notification worker or delivery was exercised.
- The issue response identifies the newly issued package as transmittal business version 2. The transition event still references the exact draft input version 1, as the approved Design fixture requires.
- Reused command IDs replay their saved result only when the request fingerprint matches. A create-command result is retained separately so a retry after the draft changes or is issued still returns the original draft result.

## Verification evidence

- TDD: the initial transmittal feature test failed before the route existed. A later regression test exposed that create-command replay reflected the later sent state; it failed before the result snapshot fix and passed afterward.
- `php artisan test --compact tests/Feature/Design/DesignTransmittalTest.php`: **6 tests passed, 71 assertions**.
- `composer test`: **139 tests passed, 641 assertions**.
- `composer analyse`: passed with **0 PHPStan errors**.
- `composer format:check`: passed.
- Contract `npm run validate`: passed for foundation, access, API, workflow, all five phase contracts, Communications, and the all-five integration fixture.
- Contract `npm run lint:openapi`: passed for **9 public OpenAPI documents**. It reports one pre-existing warning on `/api/v1/health`: that operation lacks a 4xx response.
- Fresh SQLite migration smoke: all migrations applied; the last migration rolled back and reapplied successfully. The file was isolated under `/tmp`.
- `git diff --check`: passed.

## Limits and next work

- MySQL behavior, concurrent issue contention, and production database locking were not exercised; the test suite uses SQLite. Sequence uniqueness and row-lock code therefore still need a MySQL-backed integration check before production use.
- The outbox notification request is durable, but recipient resolution and delivery are not connected in this slice.
- Owner receipt, reviewer assignment, review SLA/calendar, comments, technical sign-off, CEO decision, and freeze remain later Design work. Do not infer a review due date from this issued transmittal.
- There is no Dashboard UI for creating, uploading, or issuing a transmittal yet. This slice implements the API and its contract.
- **Next:** owner review of this result. After acceptance, implement Owner receipt and reviewer assignment; do not start a review clock until the unresolved SLA duration/calendar is decided.
