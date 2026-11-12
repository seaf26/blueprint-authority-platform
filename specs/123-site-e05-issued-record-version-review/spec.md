# E-05 Site issued-record version review

## Brief

- **Task:** E-05, Site batch review against the Done criterion: “Formal RFI answer and issued reports retain versions; answer changing built work requires a new IR.”
- **Repository:** `blueprint-authority-platform-pl14`, branch `codex/site-grade-d-arabic`, starting revision `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`; preserve the extensive pre-existing dirty worktree.
- **Scope:** evidence mapping across BA-E11 RFI answers, BA-E12 daily progress reports, and BA-E13 meeting minutes; no new lifecycle rule is inferred.
- **Status:** current implementation provides immutable answer/report records and exact-answer linked IR submission. This task records the mapping only. Product acceptance of whether RFI answer correction/supersession needs multiple answer records remains unresolved.
- **Login:** no browser login needed for this source-evidence review; no browser work is authorized or planned.

## Current behavior and source evidence

| Criterion | Current implementation | Evidence sources |
|---|---|---|
| Formal RFI answer is retained as an issued version | `AnswerSiteRfi` creates an answer with `business_version = 1`, `issued_at`, responder, exact approved Design revision and pinned attachments. Database triggers prohibit answer update/delete. The RFI advances to `answered`; the answer row is unique per RFI, so a later answer revision/supersession command is not currently represented. | `apps/api/app/Modules/Site/Services/AnswerSiteRfi.php`; `apps/api/database/migrations/2026_10_27_160000_create_site_rfi_tables.php`; `apps/api/tests/Feature/Site/SiteRfiTest.php::test_exact_appointed_design_consultant_issues_an_immutable_answer_against_current_revision`; `contracts/openapi/phases/site.yaml` (`answerSiteRfi`, answer projection). |
| Issued daily reports retain corrections | A correction creates a new issued report with `root_report_id`, `corrects_report_id`, and incremented `business_version`; the source report is required to remain the latest root version and is not updated. | `apps/api/app/Modules/Site/Services/ReviseDailyProgressReport.php`; `apps/api/app/Modules/Site/Services/SubmitDailyProgressReport.php`; `apps/api/tests/Feature/Site/DailyProgressReportTest.php`; `contracts/openapi/phases/site.yaml` (`reviseDailyProgressReport`). |
| Issued meeting minutes retain follow-ups | A follow-up creates a new immutable minutes record with `supersedes_minutes_id` and the exact prior business version; the prior issued record remains unchanged. | `apps/api/app/Modules/Site/Services/IssueSiteMeetingMinutes.php`; `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php::test_changed_decision_creates_a_linked_follow_up_without_changing_the_original`; `contracts/openapi/phases/site.yaml` (meeting issue/follow-up operations). |
| An answer changing built work requires a new IR | The answer itself never creates or accepts an IR. The dedicated reinspection command requires the same exact issued answer reference in its URL and request, checks the current issued answer belongs to an RFI submitted by the same Contractor account for the current Contract, and requires `requires_reinspection`. The resulting inspection request stores `linked_rfi_answer_id` and `linked_rfi_answer_business_version`. Generic IR submission cannot consume an answer that requires reinspection. | `specs/071-site-rfis/spec.md` and `tasks.md`; `apps/api/app/Modules/Site/Services/SubmitSiteInspection.php`; `apps/api/app/Modules/Site/Repositories/Eloquent/EloquentSiteRfiRepository.php`; `apps/api/database/migrations/2026_10_28_120000_add_rfi_answer_link_to_site_inspection_requests.php`; `apps/api/tests/Feature/Site/SiteRfiTest.php` and relevant inspection cases in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`; `contracts/openapi/phases/site.yaml` (`submit-reinspection`). |

## Exact gap and decision boundary

The existing behavior satisfies the criterion when “retain versions” means immutable issued answer/report records and a new issued report or minutes follow-up when corrected. The data model supports only one formal answer per RFI (`site_rfi_answers.rfi_id` is unique; answer business version is currently `1`). There is no reviewed rule defining who may supersede/reissue a formal answer, how its existing route/Design revision relationship changes, or whether an old answer remains eligible for a new IR after supersession. Adding an answer correction command, replacing the current answer, or changing reinspection eligibility would invent lifecycle authority. No runtime change is specified until that product rule is resolved.

The existing `requires_reinspection` decision and exact-answer linked IR path are the implemented boundary for work that must be inspected again. This task does not infer a new IR rule for every textual answer change.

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
- **Code changes:** none. No runtime gap proven against the supplied criterion that can safely be changed without inventing a product rule.
- **Focused regressions:** existing focused synthetic regressions provide the source mapping above; no tests were added because no runtime behavior changed.
- **Deferred by request:** all tests, lint, typecheck, build, browser, validators, and diff checks. No local role login, API mutation, email, signing, payment, or production effect.
