# E-03 Site inspection lifecycle checkpoint

## Task and revision

- **Live task:** E-03 — Correct the existing Grade C test/logic; add Grade D NCR path.
- **Task ID / linked stories:** E-03; BA-E06, BA-E07, BA-E17. The task is in Review and its Done criterion is: Grade C creates a linked correction IR without automatic NCR; Grade D creates a linked NCR; neither is payable without later A/B evidence.
- **Source state:** Notion E-03 fetched 2026-11-08; it records E-02 and Owner acceptance as remaining dependencies. DEC-06 is Resolved in the decision register for Grade C correction/no automatic NCR and Grade D automatic NCR; its task mapping is proposed and implementation validation is unverified.
- **Checkout:** `feature/blueprint-completion` at `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`. The worktree has extensive pre-existing dirty and untracked files, including inspection services, tests, fixtures, and dashboard work. This checkpoint preserved them.
- **Authoritative repository sources:** `specs/008-site-contracts/{spec.md,verification.md,e-03-grade-correction-and-ncr-outcomes.md}`, Site/Payments OpenAPI and fixtures, plus live Notion criteria BA-E06, BA-E07, and BA-E17.

## Criterion map

| Lifecycle boundary | Code and tests reviewed | Contract/authority binding |
| --- | --- | --- |
| Request and linked work item | `SubmitSiteInspection`; request submission and current signed work-item feature tests in `ExecutionAppointmentLookupTest`. | Resolves the active exact Contract work item and its source FileVersion, discipline, handover revision, approved Contractor drawing, and exact Design revision. Grade C follow-up copies the original work-item and drawing pins. |
| Assignment | `SiteInspectionQueue`, `ClaimSiteInspection`; appointed claim and reassignment feature tests in `ExecutionAppointmentLookupTest`. | Current execution appointment and scoped Consultant grant are rechecked at claim/grade. The E-03 regression uses that existing claim path for the follow-up. |
| Response and grade | `RecordGradeCCorrection`, `RecordGradeABDecision`, `RecordGradeDNcr`; atomic C/D, exact evidence, stale-source, retry, and immutable-decision tests. | The Consultant decision is bound to the claimed request, same Contract/work item, exact drawing revision, and Consultant-owned photo FileVersion. C/D persist no accepted quantity. |
| Correction/reinspection | `ResubmitGradeCCorrection`, `SubmitSiteInspection` (D redo), `ReadScopedSiteInspection`; correction chain, D response/redo, and history tests. | Follow-up requests carry exact predecessor/NCR lineage; original decision, reason, evidence, and timestamps remain append-only. The added regression checks a distinct A decision on the C follow-up. |
| Payment-source boundary | `EloquentSiteAcceptedQuantityForPaymentReader`; A/B Site-to-IPC journey test plus the added C-follow-up regression. | Only a separate accepted A/B decision on the current Contract/work item resolves as accepted quantity. No new payment eligibility was introduced. |

| Acceptance criterion | Existing implementation and regression sources | Checkpoint finding |
| --- | --- | --- |
| E-03 Done criterion: Grade C creates a linked correction IR without automatic NCR | `RecordGradeCCorrection`, `ResubmitGradeCCorrection`, `RecordGradeABDecision`; `ExecutionAppointmentLookupTest` covers atomic C decision, exact correction upload/resubmission, retry/stale-source denial, immutability, and chain projection. | Implemented in current source. The missing end-to-end assertion was that a corrected follow-up gets its own A/B quantity source while the original C IR stays failed and has no quantity. Added that regression (test-only). |
| E-03 Done criterion: Grade D creates a linked NCR | `RecordGradeDNcr` writes the immutable D decision and same-origin NCR transactionally; `SubmitSiteInspection` validates an exact NCR-linked redo source. Feature coverage includes linked NCR creation, retry and immutability, Contractor response, redo, and Grade A closeout. | Existing source covers the basic linked NCR and redo lineage. Grade D severity, required action, responsible party, deadline, and recipient notifications remain decision-gated below. |
| E-03 Done criterion: neither C nor D is payable without later A/B evidence | C and D decision tests assert no accepted quantity; `EloquentSiteAcceptedQuantityForPaymentReader` admits only A/B decision rows in accepted state; `SiteGradeAcceptedQuantityIpcJourneyTest` covers A/B reads. | Added an end-to-end C-follow-up → A → exact payment-reader assertion. The follow-up’s own accepted quantity is the only quantity source; the original failed IR remains correction-required. No payment rule changed. |
| BA-E06 AC1: C closes original as failed/non-payable and creates a linked follow-up | `RecordGradeCCorrection`; `ExecutionAppointmentLookupTest::test_appointed_consultant_records_an_atomic_grade_c_correction_without_quantity_or_ncr`. | Covered: exact predecessor, retained reason, no quantity/NCR. |
| BA-E06 AC2: unfinished correction cannot be treated as accepted | `ResubmitGradeCCorrection`; grade services and A/B-only payment reader; resubmission and grade regressions. | The new regression proves no quantity before follow-up Grade A and no quantity on original C. |
| BA-E06 AC3: C alone creates no NCR | `RecordGradeCCorrection`; atomic C test asserts zero NCR rows and no linked-NCR event field. | Covered. Independent manual NCR remains a separate workflow. |
| BA-E06 AC4: ready follow-up is resubmitted and reinspected without losing original history | `ResubmitGradeCCorrection`, `ClaimSiteInspection`, `RecordGradeABDecision`, `ReadScopedSiteInspection`; resubmission and exact-chain tests. | Source implements the sequence; the new regression exercises the linked follow-up through a distinct Grade A decision and quantity. |
| BA-E07 AC1: D creates NCR with severity, redo action, responsible party, deadline | `RecordGradeDNcr` stores the immutable linked NCR reason, source, contract/work item, drawing, and evidence. | Only the source-bound linked NCR portion is implemented. Severity/action/party/deadline require the unresolved owner/RE policy; none was invented. |
| BA-E07 AC2: notify RE, Contractor, Owner; rejected work excluded from IPC | D transaction rejects original IR and has no quantity; Site notification delivery is not implemented for this outcome. | Exclusion is covered. Recipient delivery is a remaining gate; no outbound notice or new notification rule added. |
| BA-E07 AC3: redo creates new IR linked to D IR and NCR; only later accepted inspection supports payment | `SubmitSiteInspection::gradeDNcrLinkIsCurrent`, `RecordGradeABDecision`; Grade D redo and Grade A closeout tests. | Exact same-contract/work-item/discipline lineage and later A acceptance are already exercised. The new C regression separately protects C correction lineage. |
| BA-E07 AC4: preserve original D evidence, instructions, later IRs, NCR decisions | `ReadScopedSiteInspection::gradeDNcrHistory`; full Contractor response / Consultant decision / redo test asserts ordered exact refs and versioned evidence IDs. Web history source coverage exists. | Source and regression coverage present; bulk execution and broader authorized-reader review remain pending. |
| BA-E17 AC1–2: premature C records required reason, failed/non-payable state and linked follow-up, no automatic NCR | `RecordGradeCCorrection`; C API test and Site fixture validator assertions. | Covered. |
| BA-E17 AC3: performance history links the false-IR event to exact C decision/reason without deduction | `PrematureIrHistory` projects the decision/reason without a deduction field; Site contract fixture and validator cover the link. | The performance calculation is absent and remains a separate policy decision; no scoring or deduction behavior was added. |
| BA-E17 AC4: follow-up is a separate decision; only accepted grade can support IPC | `ResubmitGradeCCorrection`, `RecordGradeABDecision`, A/B-only payment reader. | The new end-to-end regression covers a follow-up Grade A and resolves only its own quantity through the payment reader. |

## Concrete accepted gap and change

The repository already had separate Grade C correction/resubmission coverage and A/B payment-reader coverage, but no feature regression joined those paths. That left the accepted E-03 rule—C itself stays non-payable while a corrected follow-up may become eligible only through its own later A/B decision—without a single end-to-end assertion.

Added only `test_grade_c_follow_up_requires_its_own_accepted_grade_before_it_can_supply_payment_quantity` in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`. It uses synthetic records and the existing API/services. It checks zero quantity after C, exact follow-up resubmission and claim, a separate Grade A decision on that follow-up, and the exact follow-up quantity/work item/grade returned by `SiteAcceptedQuantityForPaymentReader`. No runtime code, API contract, fixture, payment eligibility rule, or task status changed.

## Paths

- **Added regression source:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`.
- **Checkpoint report:** `docs/superpowers/plans/2026-11-08-site-inspection-lifecycle-report.md`.
- Existing dirty lifecycle files reviewed include `SubmitSiteInspection`, `SiteInspectionQueue`, `ClaimSiteInspection`, `RecordGradeCCorrection`, `ResubmitGradeCCorrection`, `RecordGradeABDecision`, `RecordGradeDNcr`, and `ReadScopedSiteInspection`; they were not modified by this checkpoint.

## Gates and remaining work

- E-03 remains **Review**, pending E-02 dependency, bulk verification, and Owner acceptance. Do not mark it complete.
- DEC-06 is only proposed. Grade D severity, redo requirements, responsible party, deadline/SLA, and notification recipients/delivery remain unresolved; complete only the source-bound NCR behavior that has an accepted rule.
- BA-E17 performance-history calculation lacks an accepted counting/window rule. Its projection remains linked to the exact Grade C decision and reason without a deduction.
- The repository verification matrix still marks some follow-up/reinspection behavior absent even though current dirty code and tests now provide it. This checkpoint records the current source review without rewriting broader verification claims or accepted evidence pins.

## Checks

- `php -l apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — to be run after this report is written.
- `git diff --check -- apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php docs/superpowers/plans/2026-11-08-site-inspection-lifecycle-report.md` — to be run after this report is written.
- PHPUnit, contract validators, static analysis, builds, and browser review were not run; regression sources are queued for the planned bulk verification pass.
