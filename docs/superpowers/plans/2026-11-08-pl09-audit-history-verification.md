# PL-09 duplicate source-version regression verification

## Independent review

- The first append reads the existing valid synthetic `audit-event/v1` fixture and commits it through `AppendSharedAuditEvent` inside a database transaction.
- The second event is created from the same fixture, so it keeps the same event type, source record type and ID, and `afterVersion`; only its event ID changes to another valid UUID.
- The append service validates the envelope and transaction before the repository insert. The changed event ID avoids the event-ID unique key; the duplicate source tuple therefore reaches the intended `shared_audit_record_version_once` database constraint.
- The test requires a `QueryException` naming that constraint, then verifies the table contains exactly one row, the original source/version remains, and the second event ID is absent.
- The case relies on no actor authorization or unrelated business policy. Its assertions use the existing schema constraint and persistence primitive directly.
- The report accurately describes this as focused evidence. It keeps Auditor export, retention, signature invalidation, broader PL-06 acceptance, and PL-09 closure open.

## Reviewed paths

- `apps/api/tests/Feature/Foundation/SharedAuditEventPersistenceTest.php`
- `docs/superpowers/plans/2026-11-08-pl09-audit-history-report.md`

No defect was found in the added case or report; no correction was needed.

## Checks

- PHP syntax passed for `SharedAuditEventPersistenceTest.php`.
- Scoped `git diff --check` and trailing-whitespace scan passed for the reviewed paths and this report.
- Tests and database/Redis/build/browser/contract checks were not run.

PL-09 remains open and is not claimed complete.
