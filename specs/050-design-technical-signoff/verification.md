# Task 050 — Verification: exact-revision technical sign-off

**Status:** Implemented and locally verified; awaiting Seaf's review. Not marked Done. No commit, push, merge, or deployment.

## Implemented

- Added the authenticated Design sign-off API route and a thin request controller.
- The service requires the current project-scoped `design.signoff.record` permission, the Owner Technical Reviewer role, the correct Design discipline, and current assignment to a received package containing the exact revision.
- Any non-Closed Major comment on the drawing blocks sign-off. A successful command records one immutable sign-off, changes the revision to `pending-ceo-approval`, and writes audit, workflow-transition, and CEO-decision notification-request outbox rows in the same database transaction. This is only a durable request; no notification was delivered.
- Commands are idempotent for an identical current-authority retry; changed payloads conflict. The response follows the shared Design command-result contract and exposes no evidence storage metadata.

## Checks

| Check | Result |
| --- | --- |
| TDD focused API tests | Passed: 2 tests covering exact revision/assignment, Major blocker, state readback, audit/outbox, and retry; first sign-off request failed with 404 before route implementation |
| Full API suite | Passed: 153 tests, 888 assertions |
| PHPStan | Passed: 0 errors |
| Pint format check | Passed |
| Full contracts tests, Node 22.23.2 | Passed: 360 tests |
| Contract validation | Passed for foundation, access, API, all five phases, Communications, and all-five integration |
| OpenAPI lint | Passed for 9 public documents; existing warning remains on the health route's missing 4xx response |
| Isolated SQLite migrations | Fresh migration, latest migration rollback, and reapply all passed |
| `git diff --check` | Passed |

## Limits

- Tests use SQLite; MySQL row-lock/concurrency behavior remains unverified.
- The API step is not connected to a dashboard action yet; no authenticated browser smoke was run.
- This implements only technical sign-off. CEO approval/rejection, complete-register discipline freeze, all-five tender readiness, notification delivery, and any legal signature are later work.
- D-03 remains open: review SLA duration/calendar are unresolved, and its dependency acceptance is not established. No SLA or due date was invented here.
