# Site inspection request claim conformance

## Brief

- **Task ID:** SITE-INSPECTION-REQUEST-CLAIM-01
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- **Status:** active local work; Seaf review pending.
- **Owned files:** `contracts/schemas/site-contracts.schema.json`, `apps/api/app/Modules/Site/Services/ClaimSiteInspection.php`, `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, and this folder's `spec.md`, `plan.md`, `tasks.md`, and `verification.md`.
- **Dependencies:** the existing uncommitted Site submit/queue/claim runtime, active Site Contract and completed handover source readers, current scoped-grant policy, approved Design revision reader, Controlled Evidence metadata reader, and existing `workflow.transition.committed` envelope.

## Scope

The approved Site contracts already define the submit → open queue → first eligible Consultant claim workflow. This slice does not rewrite those pins. It verifies the existing server-side flow and corrects the one observed conformance gap: a successful claim must atomically write its claim state, audit, and an outbox event valid under the existing Site committed-event contract.

The existing generic event type remains `workflow.transition.committed`; the contract-pinned command/transition value is `site.ir.claim`. The producer is the existing Site contract producer, `site-contract` version `1.0.0`. No new event type, queue state, scheduler, deadline, quantity, rate, grade rule, or legal effect is introduced.

## Acceptance mapping

1. Existing submission validation continues to server-resolve the active signed Contract work item, current approved Contractor drawing, exact approved Design revision, and evidence pins.
2. Existing queue and claim policy continue to limit access to current eligible Consultant execution engineers in Contract/project/discipline scope.
3. Existing locked claim and unique request constraint continue to admit exactly one claimant.
4. Existing source, scope, idempotency, and stale-source tests continue to deny invalid submissions and claims safely.
5. The successful claim outbox payload uses only the established committed-event envelope and validates `site.ir.claim`; audit and outbox remain in the claim transaction.

## Limits and next dependency

This does not make Site workflow complete or accepted. Contract lifecycle creation of signed work items, Grade A/B quantity/allocation, appointment scheduling, notification delivery, and unresolved Site decisions remain out of scope. Next dependency is owner review of the exact local verification and subsequent integration of the existing dirty Site work; no story is marked Done.
