# E-01 Site inspection reassignment checkpoint report

- **Task:** E-01 / BA-E08 — reassignment of a claimed overdue Site inspection.
- **Checkpoint:** 2026-11-08; revision `5470a1d` on `feature/blueprint-completion` (working tree contains broader pre-existing dirty work).
- **Scope:** Inspect the existing reassignment command and add missing focused coverage only. E-01 remains open; this is not an E-01 completion claim.

## Current behavior

`ReassignSiteInspection` already performs the reassignment transaction. It checks the acting account's current contract-scoped `site.ir.claim` permission and execution appointment, requires a claimed inspection at the submitted record version, rechecks the current Contract/handover/source chain, and requires a distinct active target account with the current same-company Site Engineer grant, discipline, and appointment scope. It transfers the current claim, appends immutable reassignment history and audit/outbox records, and notifies the replacement in-app. Command ID plus request fingerprint preserves the original result on an idempotent retry and rejects key reuse for a different request.

The deadline scanner resolves the latest assignment, starts the response interval at the later of the outage-adjusted due time and the assignment timestamp, and rechecks assignment state before committing an immutable breach. Existing tests cover reassignment replay, single-winner concurrency, grant/company/discipline and actor revocation, an overdue breach preserved after reassignment, and the replacement's fresh four-hour boundary. The inspection's original due time is unchanged. No automatic grade, penalty, payment, or email effect is introduced.

## Implemented rule and change

No command implementation change was needed. Added one regression assertion to the existing reassignment authorization test: after the Consultant execution appointment expires, a reassignment request is forbidden even when the actor and target grants are restored to active. This makes the execution-time appointment check explicit in regression coverage.

## Exact changed paths

- `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — stale execution appointment denial coverage.
- `docs/superpowers/plans/2026-11-08-site-inspection-sla-reassignment-report.md` — this checkpoint report.

## Coverage and checks

- Coverage added for: expired execution appointment blocks reassignment; no reassignment history or claim mutation is expected on denied cases by the surrounding authorization test.
- Tests were **not run**, as instructed; bulk test execution remains deferred.
- Source/hygiene checks passed: `php -l apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` reported no syntax errors; `git diff --check -- apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` and the corresponding `--no-index --check` for this new report emitted no whitespace errors. No test command was run.

## Remaining risks and dependencies

Bulk MySQL verification, broader E-01 acceptance, upstream Contract/handover/drawing workflow dependencies, bilingual browser review, P-02 integration, and Owner review remain open. This checkpoint does not validate race behavior against a live MySQL service or mark E-01 complete.
