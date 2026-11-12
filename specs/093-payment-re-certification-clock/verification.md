# Verification evidence

## State

- Feature branch: `feature/payments-re-certification-clock`
- Base: `feature/site-drawing-decisions-01-dashboard` at `0ab98de`
- Authoritative database: local DBngin MySQL 8, database `blueprint_authority_payments_test`
- SQLite: not used
- Docker: not used locally
- GitHub push and CI: pending
- Owner review: open
- Merge/deployment: not performed

## Checks completed

- API Payments feature test `CertifyIpcQuantityTest.php`: **11 tests, 161 assertions passed** on DBngin MySQL.
- Web dashboard data, QS certification, and RE certification tests: **111 tests passed**.
- Payments contract validation tests: **25 tests passed**.
- Next.js typecheck: passed (`next typegen && tsc --noEmit`).
- Next.js production build: passed; includes the RE queue and command BFF routes and Payment dashboard page.
- PHPStan for `app/Modules/Payments`: passed, zero errors.
- Pint for changed PHP files and API routes: passed.
- OpenAPI lint: passed all **9 public contract documents**. One pre-existing warning remains on `/api/v1/health` because it lacks a 4xx response.
- `git diff --check`: passed.

## Scope limits and acceptance

- RE certification records the first committed server timestamp as the immutable IPC clock origin; an exact retry returns that original time.
- Event envelopes use the approved `payments-closeout/1.0.0` producer and exact `ipc-version` source.
- No due date, money, payment status, Owner payment instruction, transfer, penalty, final account, provider setup, or real grant was added.
- This implementation slice is not an accepted story or a passed product gate. Review and remaining payments rules are still open.


## BA-F07 / F-04 RE certification history checkpoint — 2026-11-09

Task brief: add a read-only `contract.read` scoped immutable RE certification history, preserve historical Contract and claim business versions, expose the recorded first server certification timestamp and exact QS decision source, and provide a localized dashboard projection. The payment-period and due-date terms remain unavailable; no amount, rate, due date, Owner instruction, payment status, or return/revision policy is inferred.

Owned implementation areas: Payments API reader/service/controller/route/provider; phase and aggregate OpenAPI plus route inventory; authenticated same-origin BFF typed parser/route; Payments dashboard EN/AR history panel; source regression coverage.

Checkpoint outcome: source changes and regression coverage are present on `feature/blueprint-completion`. This worktree is intentionally dirty and was preserved. BA-F07/Payments remains open.

Checks run for this checkpoint: none. Tests, lint, build, migrations, and database commands are deferred to the planned bulk verification. Next dependency: fresh independent source-only review, followed by the bulk verification pass.

### Live API regression addition — 2026-11-09

`CertifyIpcQuantityTest.php` now covers the existing read-only RE certification
history route against its live Laravel boundary: a current Contract-scoped
`contract.read` grant plus the existing effective Consultant appointment can
read the exact RE/QS/IPC linkage; a Contract business-version advance does not
rewrite the recorded historical Contract version; invalid page input is
rejected; revoked `contract.read` or appointment and an authenticated Contractor
without `contract.read` receive the safe not-found result. The assertions
preserve the RE certification/audit/outbox counts, proving the reader creates no
workflow effect. No executable check ran.
