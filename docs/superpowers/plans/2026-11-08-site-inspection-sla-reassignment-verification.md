# E-01 replacement appointment regression verification

- **Task:** Independent review of the E-01 replacement-appointment regression.
- **Repository:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`.
- **Branch and revision:** `feature/blueprint-completion`, `5470a1d` at review start.
- **Working tree:** Extensive pre-existing dirty changes, including `ExecutionAppointmentLookupTest.php`, the checkpoint report, and `tmp/`. Preserved; no unrelated files were edited.
- **Exact review scope:** The added appointment-expiry assertion in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` and `docs/superpowers/plans/2026-11-08-site-inspection-sla-reassignment-report.md`; narrowly relevant appointment lookup, reassignment transaction, and deadline scanner code.

## Findings

- The assertion expires the `execution_appointments` row itself (`effective_until` before the frozen request time). The actor and replacement grants remain active for this request. It sends a contract-scoped reassignment command with an idempotency key and expects `403 FORBIDDEN`.
- The denied requests leave the reassignment history empty and the current claim assigned to the original Consultant account. The test also includes a later denied request after revoking the actor grant; the final state assertions cover both denials.
- Execution appointments are company scoped, and the actor and replacement are required to belong to the same Consultant company. Therefore they use the same appointment row. The expired-row assertion proves that an actual execution appointment is required, though the request can be denied at the actor's initial authorization check before reaching the later replacement revalidation.
- `ReassignSiteInspection::execute` wraps the command in a database transaction. It verifies the actor's current permission and appointment, then loads and validates the replacement, re-reads the replacement company's active execution appointment, compares it with the actor's appointment, and checks current source state before updating the claim and writing reassignment history.
- `ScanSiteNotificationDeadlines` uses the current assignment's matching reassignment `occurred_at` (falling back to `claimed_at`), applies the later of that timestamp and adjusted due time, then adds four hours. Breach persistence locks and re-reads the inspection and rechecks the current assignment, responsible account, deadline, and evaluation time in a transaction.
- No defect was confirmed in the reviewed test hunk or checkpoint report. No fixes were made. E-01 is not marked complete.

## Checks

- `php -l apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed; no syntax errors.
- `git diff --check -- apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed; no whitespace errors in the path-scoped diff.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-site-inspection-sla-reassignment-report.md` — no whitespace diagnostics; exit status 1 is expected because the untracked report differs from `/dev/null`.
- Tests were not run, as instructed. Bulk verification remains deferred.

## Limits

This was a source and diff review of the specified hunk, not runtime validation. It does not independently exercise a race that changes appointment state between the actor check and target revalidation. No claim of E-01 completion is made.
