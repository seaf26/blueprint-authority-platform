# Task 045 verification — Owner receipt and reviewer queue

**State:** Locally implemented and verified; owner review pending. No commit, push, merge, or deployment.

## Implemented behavior

- A current project Owner Document Controller can record one receipt against a sent transmittal, using the exact issued business version and concurrency version. The receipt records its own server timestamp and `under-review` state; the immutable sent timestamp and issued package are unchanged.
- The receipt command assigns one or more currently active Owner-company accounts whose current project grant includes the Owner Technical Reviewer role and Design workspace read permission.
- Receipt, assignments, audit, command result, and `design.transmittal.receive` outbox event commit in the same transaction. Replaying the same command returns its stored result; a changed payload conflicts.
- Assigned reviewers with current project access can read a project-scoped queue containing the exact transmittal, cover-letter FileVersion, drawing-revision IDs, business versions, and revision FileVersion IDs. The response omits object versions, checksums, URLs, and storage locators. A user without reviewer access is denied.
- The previous issue API response was corrected to return the issued package's current business version 2; the issue transition event references the input draft version 1.

## Acceptance coverage

- **BA-D05 AC01:** Verified. Receipt status and `receivedAt` are recorded separately from `sentAt`.
- **BA-D05 AC02:** Not implemented. Review SLA duration and calendar remain a product validation item; no due time is invented.
- **BA-D05 AC03:** Partially verified. Assignment and the exact-version review queue are implemented. File viewing and notification delivery are still separate work.
- **BA-D05 AC04:** Not implemented. No elapsed/remaining/overdue calculation exists until the SLA is decided. No automatic approval transition exists.
- **BA-D05 AC05:** Verified. Consultant and wrong-company reviewer attempts cannot create a receipt or assignment.

## Verification evidence

- TDD: the new receipt test failed with 404 before the route existed; it passes with the implementation.
- `php artisan test --compact tests/Feature/Design/DesignTransmittalTest.php`: **9 tests passed, 116 assertions**.
- `composer test`: **142 tests passed, 686 assertions**.
- `composer analyse`: passed with **0 PHPStan errors**.
- `composer format:check`: passed.
- `npm run validate`: passed, including the Design contract, all five phase contracts, Communications, and the all-five integration fixture.
- `npm run lint:openapi`: passed for **9 public OpenAPI documents**. One existing warning remains on `/api/v1/health` because it has no 4xx response.
- Fresh isolated SQLite migration smoke: all migrations applied, the receipt/assignment migration rolled back, and it reapplied successfully.
- `git diff --check`: passed.

## Limits and next work

- MySQL lock/concurrency behavior was not exercised. Production database behavior remains unverified.
- The queue is API-only. There is no Dashboard receipt form, reviewer picker, or review queue screen yet.
- Assigned reviewers receive queue visibility, but private evidence viewing and delivered notifications are not integrated here.
- SLA age, due, and overdue display remains open until a review duration and calendar are validated.
- **Next:** owner review of the exact local result; then wire the authenticated Dashboard queue and receipt workflow to these APIs. Keep the SLA fields absent until decided.
