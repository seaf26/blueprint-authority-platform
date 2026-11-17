# E-01 — Reassign an overdue Site inspection

## Goal and scope

Implement the RE reassignment action from E-01: a currently appointed Resident Engineer reassigns an already claimed, still-open Site inspection to another currently eligible Site Engineer in the same active execution appointment, within the current four-hour action window.

This is one E-01 implementation slice, not E-01 completion. It does not add SLA configuration, external notification delivery, penalty calculation, breach release, grading policy, or downstream payment behavior.

## Sources of truth

- Notion E-01 / BA-E08 Done criterion: overdue notice starts a four-continuous-hour RE grade/reassign window; no action creates a formal Consultant breach; one breach identity feeds P-02.
- `specs/008-site-contracts/verification.md`, BA-E08 gap: the four-hour window and immutable breach are derived/implemented, while a grade/reassign action is absent.
- Existing Site contracts and implementation: `contracts/openapi/phases/site.yaml`, `ClaimSiteInspection`, `SiteInspectionQueue`, `ScanSiteNotificationDeadlines`, `SiteInspectionRepository`, `site_inspection_claims`, `site_audits`, and the Site notification/outbox patterns.
- User-approved coding rule: unresolved product decisions should not stop independent implementation; keep uncertain policy configurable or record it for follow-up. No separate reassign permission/role rule is present in the supplied contract.

## Current implementation

- `ClaimSiteInspection` creates one unique claim for an eligible `execution-site-engineer` account and moves the request from `submitted` to `claimed`.
- `ReassignSiteInspection` updates only the current-assignee projection and appends one immutable reassignment history row, audit record, and workflow outbox event. Its actor is a current `execution-resident-engineer`; its target remains an eligible `execution-site-engineer`.
- `ScanSiteNotificationDeadlines` derives the adjusted inspection deadline and records one breach only strictly after the applicable four-hour response window. A new reassignment is accepted through the exact current window boundary; after that boundary it conflicts even if the scheduled scan has not yet recorded a breach. A permitted transfer after the adjusted deadline starts the replacement's window at the immutable reassignment time. Already-recorded breach identity remains unchanged, and a late transfer cannot create another assignment or SLA version.
- `site.ir.claim` is the existing contract-scoped capability for both the approved RE actor and the Site Engineer target. Candidate accounts are checked against their active grant, appointment, company, discipline, and current account state through the existing identity policy.
- The authorized inspection queue now exposes the server-derived response-window start and end, using the same assignment/adjusted-deadline calculation as breach creation. After a breach is recorded, it continues to show the immutable breached window; new reassignment commands are no longer accepted. The bilingual queue displays those timestamps in the project timezone; it does not calculate or mutate the timer in the browser.
- The runtime's Contractor-proposed date windows and inspection due timestamps now match the closed OpenAPI queue shape; SQL `DATETIME` values are serialized as UTC date-times before they cross the API boundary.

## Behavioral ruling

**Ruling (Owner-approved):** A replacement Site Engineer receives a fresh four-continuous-hour response window for each permitted reassignment after the outage-adjusted deadline. Reassignment before the adjusted deadline does not move the response window earlier: it still starts at the adjusted deadline. A new reassignment is permitted only through the exact current four-hour window boundary, including at the boundary itself; it is rejected after expiry even if the scheduled scan has not recorded a breach. An immutable breach always remains unchanged. Reassignment never changes the original submission time, Contract inspection due time, or verified outage adjustments. A verified replay can return the original command result after expiry, without creating a new assignment. The replacement's timer begins at the reassignment's persisted time in the overdue case.

## Data and actor inputs

- Existing synthetic active Site Contract, exact contract business version, available Site activation, completed matching handover, and currently open submitted/claimed inspection with its exact work item and approved drawing source.
- Existing current claim for a claimed request; no claim is required for an unclaimed request.
- Actor: active account in the currently appointed execution Consultant company with current contract-scoped `site.ir.claim` and `execution-resident-engineer` role for the inspection discipline.
- Target: a different active account in that same appointed company, with current matching `site.ir.claim`, role, appointment and discipline.
- Request: new idempotency UUID, expected inspection business/record version, and target customer-account ID. The server derives all company, contract, appointment, scope, permissions, and deadline data.
- All records and credentials are synthetic test fixtures. No reusable password is added to documentation.

## Acceptance criteria

1. An eligible appointed execution Resident Engineer can reassign an open claimed inspection to another currently eligible Site Engineer in the same appointed execution Consultant company; the acting account cannot be its own replacement, and unavailable target IDs are not disclosed.
2. Foreign-company, inactive, revoked, wrong-role, wrong-discipline, stale-contract, stale-handover, stale-drawing, completed, rejected, or guessed target/inspection attempts disclose no target data and do not mutate the current assignment.
3. A transfer requires exact current inspection `record_version` and an idempotency key. Replaying the same key and request returns the recorded outcome; reusing it for another actor, target, inspection, or version conflicts. Concurrent transfers cannot silently overwrite each other.
4. Every committed transfer appends immutable assignment history, an audit record, and the standard workflow outbox event, with actor, prior assignee, new assignee, execution appointment, exact source version, and timestamp. Only the current assignee receives the existing in-app assigned notification; email remains disabled.
5. Reassignment changes only the current assignee and its concurrency/business record versions. It does not alter original `submitted_at`, `due_at`, or verified outage adjustments, nor grade, accepted quantity, or payment eligibility. Before the adjusted due time, the four-hour response window still starts at that due time. After the adjusted due time and through the current window's exact boundary, the replacement gets a new four-hour response window starting at reassignment time. After the boundary, a new transfer conflicts whether or not the scheduled scan has recorded the breach. A recorded breach cannot be erased or replaced; a verified command replay does not create a new assignment or SLA version.
6. The Site review UI shows current assignee and exposes a reassignment control only to an eligible Resident Engineer. It requires choosing another eligible Site Engineer and presents safe loading, denial, stale, and success states in English and Arabic.
7. API and web contract changes are reflected in the Site OpenAPI and route inventory. Prices, payment eligibility, email, signatures, and production effects remain unchanged.

## Dependencies and unresolved policy

- Uses the active Contract, execution appointment, completed handover, current inspection source, current RE actor and Site Engineer target grants, and existing `site.ir.claim` capability.
- The approved E-01 rule assigns reassignment to a Resident Engineer. This slice reuses the existing scoped `site.ir.claim` capability, with `execution-resident-engineer` for the actor and `execution-site-engineer` for the target; it does not introduce a broader Consultant or Owner authority.
- E-01 still depends on runtime SLA source/configuration, scheduled execution evidence, complete reassignment/grade acceptance, cumulative reporting, and linked P-02 consumption. No penalty or Consultant-fee effects are introduced here.

## Files expected to change

- API migration and Site repository interface/implementation for append-only reassignment commands/history.
- Site reassignment service/controller and route, plus Site OpenAPI operation/schema and route inventory evidence where applicable.
- Site inspection queue projection and dashboard UI/BFF for eligible targets and reassignment.
- Synthetic regression sources for idempotency, current-grant/appointment checks, concurrency, unchanged deadline, and post-window breach preservation.
- This spec and a task/deferred-verification checklist.

## Deferred bulk verification checklist

- [ ] Run `cd apps/api && php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` serially against isolated MySQL. The file has synthetic cases for successful assignment and reassignment, exact history/outbox/notification, idempotent replay and conflicting-key reuse, concurrent stale-version conflict, revoked actor/target, foreign-company and wrong-discipline target denial, unchanged submitted/deadline timestamps, exact-boundary acceptance, expired-before-scan denial, a fresh replacement window, exact four-hour escalation, and immutable recorded-breach identity.
- [ ] Run Site OpenAPI validation and route inventory coverage, including `site.ir.reassign` and the new claimed-item queue projection.
- [ ] Run PHP formatting/static checks and web `test:foundation`, lint, typecheck, and build.
- [ ] Authenticated synthetic browser walkthrough in English and Arabic, including empty/loading/denied/stale/success states and mobile layout.
- [ ] Verify audit history is append-only and exactly one immutable breach remains keyed to the original inspection/deadline.
- [ ] Bulk `git diff --check` and independent source review.

No tests, validators, lint, typecheck, build, browser walkthrough, database mutation, or seeding are run during the coding phase.

## Decision record — 2026-11-07

- Owner selected: **fresh four-hour response window for the replacement**.
- The existing reassignment service and overdue scanner derive that window from the current assignment timestamp, bounded below by the unchanged outage-adjusted Contract due time. Once an immutable breach exists, reassignment preserves it.
- The queue projection reuses the same response-window service and returns the current start/end to authorized queue readers. The replacement timer is visible in EN/AR, reassignment feedback says that the original due time is unchanged while the overdue review window restarts for the new assignee, and the localized conflict state explains that the action window may have expired.
- This slice is implemented locally but not yet verified; E-01 remains In Progress pending the deferred checks, upstream dependencies, and Owner review.

## Authority correction — 2026-11-09

The prior local implementation incorrectly allowed an execution Site Engineer
to initiate reassignment. The approved E-01 rule requires a current Resident
Engineer instead. The command and claimed-item queue now check the actor's
existing `site.ir.claim` grant with the `execution-resident-engineer` role and
an effective execution appointment; eligible targets remain distinct current
`execution-site-engineer` accounts in the same appointed Consultant company.
The reassignment history, immutable breach behavior, original due time, and
fresh replacement response window are unchanged.

## Authority correction checkpoint — 2026-11-09

- `ReassignSiteInspection` now requires the existing `site.ir.claim` capability
  with the Resident Engineer role for the actor, while retaining the Site
  Engineer role for the replacement target.
- The claimed-inspection queue keeps Site Engineer visibility but returns
  assignable targets only to a current eligible Resident Engineer, so the
  existing localized UI exposes no reassignment control to the prior actor.
- Focused API regression source denies a Site Engineer reassignment and proves
  the appointed RE's successful same-company transfer. No test, validator,
  lint, typecheck, build, migration, seeder, or browser check ran; E-01 remains
  open for bulk verification and Owner review.

## Approved reassignment follow-up — 2026-11-13

- **Brief:** complete the approved E-01 rule on `dev` at `0d66e84`: a currently authorized Resident Engineer may transfer a claimed inspection to another currently appointed Site Engineer, preserving original assignment history and starting the replacement's fresh four-hour response window. Owned sources are `ReassignSiteInspection`, the assignment/SLA regressions, this spec, the E-01 task ledger, and the Blueprint Authority full-completion plan.
- **Contract:** current `site.ir.claim` authority and execution appointment for the RE; another active same-appointment `execution-site-engineer` with matching discipline; transaction-time source/authority checks; append-only reassignment, audit, and outbox; original due time and immutable breach remain unchanged; the replacement timer starts at the later of adjusted due time and reassignment time. No grade, payment, penalty, escalation, or email rules are added.
- **Implementation state:** the API command, UI/API contract, transaction checks, and four-hour calculation already exist on the requested baseline. The successive-transfer regression compares all stored field values of the first history row before and after the later transfer, binds each command ID to its exact history row, audit metadata `assignmentId`, and outbox event `causationId` plus assignment reference, then reads the current queue after transfer two. It expects the final replacement's approved 14:00–18:00 UTC four-hour window and unchanged original due time.
- **Checks:** no tests or quality checks were run for this follow-up. Include the source regression in the final coordinated Site/API/MySQL, route/OpenAPI, and EN/AR browser pass.
- **Dependency:** bulk verification and independent review; E-01 remains open and is not marked complete.

## E-01 response-window enforcement checkpoint — 2026-11-16

- **Brief:** enforce the current instruction that an RE's new reassignment action must occur within the active four-hour inspection response window.
- **Rule:** allow a new assignment through the exact current window deadline; reject it after expiry even if the scheduled scanner has not written a breach. A recorded breach stays immutable. Verified command replay may return its historical result after expiry without advancing assignment/SLA state. Missing adjusted deadline data fails closed. The replacement RE/SE target must be a different account from the acting RE.
- **Changes:** the reassignment service now checks the existing outage-adjusted due-time/current-assignment window before creating a new immutable assignment, audit, outbox, or notice. Added deferred API sources for exact-boundary success, expired-before-scan denial, recorded-breach immutability, self-target denial, and existing no-grade/payment side effects. Extended the deferred Web source to cover safe 409 feedback and the API contract.
- **Verification:** no tests, lint, static analysis, contract validation, build, browser, database check, commit, or push was run.
- **State:** E-01 remains open pending the coordinated verification and review phase.
