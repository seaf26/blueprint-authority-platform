# E-05 Site issued-record version review

## Brief

- **Task:** E-05, Site batch review against the Done criterion: “Formal RFI answer and issued reports retain versions; answer changing built work requires a new IR.”
- **Reviewed worktree:** `blueprint-authority-platform-pl14`, branch `dev`, revision `51550fb`; preserve the extensive pre-existing dirty worktree and `tmp/`.
- **Scope:** evidence mapping across BA-E11 RFI answers, BA-E12 daily progress reports, and BA-E13 meeting minutes; no new lifecycle rule is inferred.
- **Status:** current implementation provides immutable answer/report records and exact-answer linked IR submission. This task records the mapping only. Product acceptance of whether RFI answer correction/supersession needs multiple answer records remains unresolved.
- **Login:** no browser login needed for this source-evidence review; no browser work is authorized or planned.

## Current behavior and source evidence

| Criterion | Current implementation | Evidence sources |
|---|---|---|
| Formal RFI answer is retained as an issued version | `AnswerSiteRfi` creates an answer with `business_version = 1`, `issued_at`, responder, exact approved Design revision and pinned attachments. Database triggers prohibit answer update/delete. The RFI advances to `answered`; the answer row is unique per RFI, so a later answer revision/supersession command is not currently represented. | `apps/api/app/Modules/Site/Services/AnswerSiteRfi.php`; `apps/api/database/migrations/2026_10_27_160000_create_site_rfi_tables.php`; `apps/api/tests/Feature/Site/SiteRfiTest.php::test_exact_appointed_design_consultant_issues_an_immutable_answer_against_current_revision`; `contracts/openapi/phases/site.yaml` (`answerSiteRfi`, answer projection). |
| Issued daily reports retain corrections and evidence pins | A correction creates a new issued report with `root_report_id`, `corrects_report_id`, and incremented `business_version`; the source report remains unchanged. Every replacement photo must be an original FileVersion owned by the replacement report's exact next business version, and the issued content stores those exact IDs. | `apps/api/app/Modules/Site/Services/ReviseDailyProgressReport.php`; `apps/api/app/Modules/Site/Services/SubmitDailyProgressReport.php`; `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php::test_daily_report_correction_creates_a_linked_immutable_issued_version`; `contracts/openapi/phases/site.yaml` (`reviseDailyProgressReport`). |
| Issued meeting minutes retain follow-ups and evidence pins | A follow-up creates a new issued minutes record linked to the exact prior minutes ID/version; issued FileVersions are validated against the new minutes record's exact scope and version. Completion evidence remains attached to its original action/version, and issuing a follow-up leaves the prior minutes and completed action unchanged. | `apps/api/app/Modules/Site/Services/IssueSiteMeetingMinutes.php`; `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php::test_changed_decision_creates_a_linked_follow_up_without_changing_the_original`; `contracts/openapi/phases/site.yaml` (meeting issue/follow-up operations). |
| An answer changing built work requires a new IR and preserves prior acceptance | The answer itself never creates or accepts an IR. The dedicated reinspection command requires the same exact issued answer reference in its URL and request, checks the current issued answer belongs to an RFI submitted by the same Contractor account for the current Contract, and requires `requires_reinspection`. A new inspection request stores `linked_rfi_answer_id` and `linked_rfi_answer_business_version`; target identity prevents reuse of an existing request. The answer regression snapshots an already accepted IR and its Payment accepted-quantity projection before issuance and confirms both remain unchanged with no follow-up IR created by the answer. Separate submission regressions require a fresh IR ID and exact answer version; generic IR submission cannot consume an answer that requires reinspection. | `specs/071-site-rfis/spec.md` and `tasks.md`; `apps/api/app/Modules/Site/Services/SubmitSiteInspection.php`; `apps/api/app/Modules/Site/Repositories/Eloquent/EloquentSiteRfiRepository.php`; `apps/api/database/migrations/2026_10_28_120000_add_rfi_answer_link_to_site_inspection_requests.php`; `apps/api/tests/Feature/Site/SiteRfiTest.php::test_exact_appointed_design_consultant_issues_an_immutable_answer_against_current_revision`; `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php::test_contractor_can_submit_a_new_inspection_linked_to_its_exact_issued_rfi_answer`; `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php::test_rfi_reinspection_follow_up_requires_its_exact_answer_and_generic_inspections_remain_unrelated`; `contracts/openapi/phases/site.yaml` (`submit-reinspection`). |

## Exact gap and decision boundary

The existing behavior satisfies the criterion when “retain versions” means immutable issued answer/report records and a new issued report or minutes follow-up when corrected. The data model supports only one formal answer per RFI (`site_rfi_answers.rfi_id` is unique; answer business version is currently `1`). There is no reviewed rule defining who may supersede/reissue a formal answer, how its existing route/Design revision relationship changes, or whether an old answer remains eligible for a new IR after supersession. Adding an answer correction command, replacing the current answer, or changing reinspection eligibility would invent lifecycle authority. No runtime change is specified until that product rule is resolved.

The existing `requires_reinspection` decision and exact-answer linked IR path are the implemented boundary for work that must be inspected again. This task does not infer a new IR rule for every textual answer change.

### Source reconciliation — 2026-11-16

The accepted-work case is covered by two complementary deferred regression sources: the answer issuance test proves that recording a response leaves the previously accepted inspection and accepted-quantity Payment projection unchanged and creates no follow-up IR; the inspection submission tests prove that the required follow-up is a distinct new IR pinned to the exact issued answer ID/version. This confirms the existing boundary without adding another inspection lifecycle or changing payment semantics. The two sources are not a single end-to-end sequence and have not been executed in this coding batch.

The report and minutes evidence paths were also checked at source level: report corrections pin photos to the new report's exact next business version, and meeting minutes pin issued files to the new minutes record while action-completion evidence stays with the original action. Existing regression sources assert the prior issued records remain unchanged after correction/follow-up.

## Data and fixture sources

- Synthetic persisted API fixtures: `apps/api/tests/Feature/Site/SiteRfiTest.php`, `DailyProgressReportTest.php`, `MeetingMinutesWorkflowTest.php`, and Site inspection feature coverage in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`.
- Published Site examples: `contracts/fixtures/site.fixture.json` and `contracts/fixtures/site-meeting-minutes.fixture.json`.
- API contracts: `contracts/openapi/phases/site.yaml` and its aggregate inclusion in `contracts/openapi/v1.yaml`.
- Existing behavior notes: `specs/071-site-rfis/{spec,tasks,verification}.md`, `specs/070-site-daily-progress-reports/{spec,tasks,verification}.md`, `specs/076-site-meeting-minutes/{spec,tasks,verification}.md`, and `specs/008-site-contracts/{spec,plan,verification,tasks}.md`.
- All referenced test data is synthetic. This task does not access or modify a database.

## Acceptance and disposition

1. Keep the current immutable issued RFI answer and exact Design revision pin.
2. Keep corrected daily reports as linked immutable versions.
3. Keep changed meeting decisions/actions as linked immutable follow-up records.
4. Keep the new-IR path bound to the exact issued RFI answer version when that answer requires reinspection.
5. Do not add behavior where authority rules are unspecified. Resolve whether formal RFI answer supersession is required before designing its command, schema, API and eligibility rules.
6. Do not mark E-05 or BA-E11/12/13 Done. Owner review and full Site acceptance remain external gates.

## Dependencies, affected files, deferred checks

- **Dependencies:** owner/product clarification on answer supersession and the meaning of “retain versions”; owner review of E-05 acceptance; full Site integration and authenticated presentation acceptance.
- **Code/API/UI changes:** none. Source review found no runtime or public-contract gap against the supplied criterion.
- **Focused regressions:** existing synthetic source regressions provide the evidence mapping above, including accepted-inspection/payment isolation and exact-answer fresh-IR submission. No test was added because no runtime behavior changed.
- **Verification:** `git diff --check` passed. By request, tests, lint, typecheck, static analysis, database checks, contract validators, build, and browser walkthrough were not run. No local role login, API mutation, email, signing, payment, or production effect occurred.
