# E-03 Grade C correction and Grade D NCR outcomes

## Task brief

- **Task:** E-03 corrected Grade C and Grade D NCR outcomes.
- **Checkpoint base:** `dev` at `398e87a` for the 2026-11-16 E-03 checkpoint; this is the pre-change base, not the post-change revision. Preserve the existing unverified checkpoint below.
- **Owned change:** E-03 source reconciliation and concrete Grade C correction-chain gaps, with narrow runtime and deferred regression updates only where required by accepted criteria.
- **Required contracts:** `specs/008-site-contracts/{spec.md,verification.md}`, `contracts/openapi/phases/site.yaml`, `contracts/openapi/phases/payments-closeout.yaml`, and the Site/Payments source fixture records.
- **Next dependency:** parent review, then the final bulk verification phase. Notion is updated by the parent after review.

## Current behavior and source mapping

- `apps/api/app/Modules/Site/Services/RecordGradeCCorrection.php` stores a Grade C decision, changes the original IR state, and creates a distinct follow-up inspection request with `predecessor_inspection_request_id` pointing to the original. The decision and returned result carry `correction_inspection_request_id` / `correctionIrRef`. This path does not create a Grade D NCR or accepted quantity.
- `apps/api/app/Modules/Site/Services/ResubmitGradeCCorrection.php` updates only the linked follow-up IR and its evidence/version; it preserves the predecessor and Grade C decision.
- `apps/api/app/Modules/Site/Services/RecordGradeDNcr.php` creates one Grade D decision and one NCR in the same transaction, both linked to the same IR and contract; the decision/result/outbox expose `linkedNcrRef`. It does not create an accepted quantity and does not assign severity, deadline, or payment consequence.
- `apps/api/app/Modules/Site/Services/ReadScopedSiteInspection.php` validates correction-chain and NCR links and returns Grade C correction history, Grade D linked NCR history, and accepted-quantity references only when present on the A/B path.
- `apps/api/app/Modules/Site/Contracts/EloquentSiteAcceptedQuantityForPaymentReader.php` joins Site accepted-quantity rows only to `site_inspection_grade_ab_decisions`, explicitly filters grades to A/B, and requires the IR state `accepted`. C/D records cannot resolve as payment quantity sources through this port.
- The inspection detail dashboard at `apps/web/src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx` renders Grade C correction history and follow-up navigation separately from the Grade D decision and linked NCR. Grade D response/review forms are shown from scoped projection capabilities.
- `contracts/fixtures/site.fixture.json` includes `SITE-GRADE-C` with `correctionIrRef`, forbidden effects `no automatic NCR` and `no payable quantity`, and a Grade D decision case with `linkedNcrRef`. The fixture contains accepted quantities only on A/B decisions.
- `contracts/fixtures/payments-closeout.fixture.json` includes `PC-IPC-GRADE-C-DENIED`, whose expected outcome denies the C decision as an IPC source with no IPC mutation/event; the positive dependent accepted quantity example uses its own later Grade A decision.
- Contract statements are in `specs/008-site-contracts/spec.md`; the Site and Payments OpenAPI text describes Grade C correction, Grade D NCR, and A/B-only payment source eligibility.

## Proven gaps

The notification portion of BA-E03 AC4 was missing for the Owner. Grade A/B/C already stored an exact-decision outcome notice for the submitting Contractor, but no Owner receipt existed. Grade A/B/C now also stores a generic in-app outcome notice for the exact Owner Project Manager designated by the current completed handover, only while that account has current Contract-scoped `site.ncr.read` authority. Inbox reads revalidate the exact decision, resulting IR state, Contract and handover designation. The Owner notice carries no grade, quantity, evidence, or payment data. Grade D already uses its designated-party notice path. External delivery remains absent. This is source implementation only; runtime and UI behavior remain unverified.

Do not alter correction, closure, severity, thresholds, or payment rules without their accepted criteria.

## Grade B Owner outcome notice regression source — 2026-11-16

- **Criterion:** BA-E03 AC4's in-app outcome notice for the currently designated Owner Project Manager with current exact-Contract `site.ncr.read` authority applies to Grade A/B/C.
- **Gap selected:** the existing synthetic lifecycle regressions covered Grade A and Grade C, but not the Grade B branch of the shared Grade A/B command.
- **Change:** added a Grade B case to `ExecutionAppointmentLookupTest` that records the accepted-with-conditions outcome, asserts the generic Owner notice is tied to that decision and visible in the authorized inbox, then confirms a mismatched source version hides it.
- **Verification:** source only; no tests, validators, lint, typecheck, build, browser, database, or contract checks were run. `git diff --check` is the only requested check.
- **Status:** E-03 and BA-E03 remain open pending complete bulk verification and Owner review. No notification recipient policy, external delivery, payment effect, task status, accepted evidence pin, or Notion record changed.

## Grade D designated Owner outcome notice regression source — 2026-11-16

- **Runtime review:** `RecordGradeDNcr` already creates a generic `grade-d-ncr-recorded` in-app intent inside the grade transaction for the Owner Project Manager on the current completed handover, after checking the active Owner account and exact-Contract, discipline-scoped `site.ncr.read` grant. `ListSiteNotifications` rechecks the current Grade D decision/NCR/inspection chain, Contract version, current Owner designation, and grant before showing the stored notice. No runtime change was needed.
- **Regression source:** `ExecutionAppointmentLookupTest::test_designated_owner_can_read_only_a_current_generic_grade_d_outcome_notice` covers the authorized Owner inbox result; stale notification source-version and revoked-grant suppression; the exact nested grade-decision source shape; and absence of reason, FileVersion ID, opaque evidence metadata ID, quantity, amount, and payment data from the intent. The synthetic photo fixture uses its evidence ID as the controlled-file metadata row ID, while the grade command carries only the API-supported FileVersion ID. After materialization, the test appends a new signed handover revision naming a replacement Owner Project Manager and verifies that the former Owner no longer sees the notice and the replacement does not inherit the notice addressed to the former Owner. The notice remains a fixed title/code and exact source reference.
- **Verification:** source only. No tests, validators, lint, typecheck, build, browser, database, or contract checks were run; `git diff --check` is the only requested check.
- **Status:** E-03 and BA-E03 remain open pending complete bulk verification and Owner review. No delivery channel, notification recipient policy, business rule, payment effect, task status, or Notion record changed.

## Grade C correction lineage and payment-source follow-up — 2026-11-16

- **Source review:** Grade C creation already resolves the exact claimed IR, Consultant appointment, current approved Contractor drawing/version, and Consultant photo FileVersions. It creates one immutable decision and a distinct linked follow-up that copies the original Contract, handover, work item, drawing, location, discipline, activity, inspection type, and Contractor submitter pins. Resubmission stores immutable evidence against the follow-up's next business version. Inspection history already checks both directions of the exact chain and fails closed on malformed links. Payments resolves only accepted Grade A/B quantity rows.
- **Concrete gap:** the resubmission command verified that a Grade C decision existed for the follow-up and that the follow-up's own sources were current, but did not independently compare the immutable decision and follow-up source pins to the predecessor inspection before accepting evidence.
- **Implementation:** resubmission now locks and rechecks the predecessor, requires its current correction-required state, and compares the decision's exact original IR and drawing pins plus the follow-up's Contract, handover, work item, drawing, NCR lineage, location, activity, discipline, inspection type, and submitter pins. A mismatch returns the existing source-changed outcome before evidence or receipt writes.
- **Deferred regression sources:** Grade C creation now asserts exact predecessor/decision/follow-up and copied drawing/handover/work-item/submitter pins, and rejects a stale drawing business version. Resubmission covers current-grant revocation denial and a mismatched immutable decision drawing pin with no correction receipt/evidence writes. The C → resubmission → separate Grade A quantity journey asserts Site payment-source and IPC eligibility are empty before an accepted quantity exists.
- **Verification:** source review and edits only. No tests, lint, static analysis, database, contract validation, build, browser walkthrough, or diff check were run.
- **Status:** E-03 and BA-E03 remain open pending the requested bulk verification, independent review, and Owner review. No closure/payment policy changed and no task or accepted-evidence pin was advanced.

## Synthetic records and seed path

- Exact contract-level source fixture: `contracts/fixtures/site.fixture.json`, transitions `SITE-GRADE-C` and `SITE-GRADE-D`. C uses synthetic source IR `30000000-0000-0000-0000-000000000004` v1, Grade C decision `81000000-0000-0000-0000-000000000003` v1, linked correction IR `30000000-0000-0000-0000-000000000006` v1, command `72000000-0000-0000-0000-000000000003`, and event `70000000-0000-0000-0000-000000000003`; expected effects explicitly forbid automatic NCR and payable quantity. D uses source IR `30000000-0000-0000-0000-000000000005` v1, Grade D decision `81000000-0000-0000-0000-000000000004` v1, linked NCR `40000000-0000-0000-0000-000000000001` v1, command `72000000-0000-0000-0000-000000000004`, and event `70000000-0000-0000-0000-000000000004`; expected effects forbid duplicate NCR and payable quantity. Both use synthetic project `01000000-0000-0000-0000-000000000001`, contract `10000000-0000-0000-0000-000000000001`, Consultant execution-site-engineer actor `50000000-0000-0000-0000-000000000002` and grant `60000000-0000-0000-0000-000000000002`. Payments denial is `contracts/fixtures/payments-closeout.fixture.json`, scenario `PC-IPC-GRADE-C-DENIED`, with synthetic grade-C IR `31000000-0000-0000-0000-000000000001` and decision `38000000-0000-0000-0000-000000000003` v1; expected result is denied with no IPC mutation or event.
- API integration source: `apps/api/tests/Feature/Payments/SiteGradeAcceptedQuantityIpcJourneyTest.php` creates synthetic A/B accepted-quantity records and resolves them through `SiteAcceptedQuantityForPaymentReader`. It is a positive payment-source path; there is no dedicated Grade C/D workflow integration test file among the current Site feature tests.
- Local preview prerequisite seed path: `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php`, invoked by `php artisan site:preview-seed` under the constraints documented in `docs/baseline/runbook.md`. It provisions the existing synthetic project/contract and accounts `preview.consultant@example.test` / `preview.contractor@example.test`, with deterministic account IDs ending `0002` / `0003` under prefix `c3000000-0000-4000-8000-`; the Consultant is granted `execution-site-engineer`, while the Contractor is `contractor-site-manager`. It provisions synthetic prerequisites but does not create submitted IRs, Grade C/D decisions, corrections, or NCR outcomes. Do not run the seeder for this task.
- **Browser/account scope:** API/contract source mapping only; no login or browser walkthrough is part of this batch. If a later review explicitly needs the local dashboard, the seeder names `SITE_PREVIEW_PASSWORD`, `LOCAL_PREVIEW_LOGIN_ENABLED`, `LOCAL_PREVIEW_LOGIN_PASSWORD`, and optionally `LOCAL_PREVIEW_OWNER_EMAIL`; values must remain private and are not recorded here.

## Acceptance

1. Grade C remains a failed decision linked to a distinct correction follow-up IR; correction stays separate from NCR and quantity.
2. Grade D remains a decision linked to one NCR; no severity, threshold, deadline, or payable quantity is inferred from C/D. Any internal outcome notice is limited to BA-E03 AC4's named, currently authorized recipients; no external delivery is inferred.
3. Correction/reinspection can later produce payment-eligible quantities only through a separate accepted Grade A/B decision and its own accepted-quantity source.
4. Payments resolves only current A/B accepted-quantity sources; C/D alone cannot mutate an IPC or emit an IPC event.
5. Parent review confirms the exact source mapping and appends one concise Notion checkpoint; final verification remains deferred.

## Dependencies

- Existing Site inspection request, contract/handover/drawing authority, Grade C correction resubmission, Grade D NCR, and accepted A/B quantity workflows.
- Existing Site-to-Payments accepted-quantity read port.
- Existing Site and Payments phase fixtures and OpenAPI contracts.

## Files inspected / ownership

- Inspected: the Site and Payments contracts/fixtures named above; Site Grade C and D command services; correction resubmission; scoped inspection projection; payment source reader; inspection detail dashboard; local preview seeder/runbook; positive A/B IPC journey.
- Changed in the 2026-11-09 AC4 follow-up: `apps/api/app/Modules/Site/Services/{RecordGradeABDecision,RecordGradeCCorrection,ListSiteNotifications,RecordSiteNotification}.php`, the Site command-center locale and notice mapping, the Site regression sources, this spec, `specs/008-site-contracts/verification.md`, and the full-completion plan.
- Existing dirty worktree changes in all implementation, fixture, and verification files remain owned by their current work and were not overwritten.

## Deferred checks

Per the batch-first instruction, regression sources are added but not executed during coding. Defer tests, lint, typecheck, build, browser walkthrough, validators, and diff checks to the final bulk phase, including the focused Grade A/C Owner-notice lifecycle cases and EN/AR command-center notice rendering.
