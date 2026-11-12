# E-05 Site RFI and issued-record checkpoint — 2026-11-08

## Task and revision

- **Task:** E-05 acceptance checkpoint for Site RFI question/Consultant answer immutability, issued progress and meeting revisions, and exact-answer reinspection before changed completed work is accepted.
- **Repository / branch:** `blueprint-authority-platform-pl14`, `feature/blueprint-completion`.
- **Starting revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- **Worktree:** extensive pre-existing edits and untracked `tmp/` were present. They were preserved; only the focused test addition and this report were written.

## Findings

- The Site RFI question source fields are protected by database immutability triggers. Its existing feature test already verifies question mutation is rejected.
- A formal Design Consultant answer is persisted as immutable `business_version = 1`, pinned to the exact Design revision and attachments. Existing implementation intentionally permits one answer row per RFI. Product rules for answer supersession/reissue remain unresolved in `specs/123-site-e05-issued-record-version-review/spec.md`; adding that command or lifecycle would exceed the accepted contract.
- The changed-completed-work path requires an explicitly flagged answer and a new Contractor inspection request linked to the exact issued answer ID/version. The answer does not create or accept an inspection. Existing tests cover missing and wrong answer references, successful exact-version linking, generic unrelated inspection submission, and the follow-up history state.
- Issued daily progress corrections create linked immutable report records with incremented business versions. Issued meeting follow-ups retain the original and reference its exact business version. Existing focused tests cover these paths.
- No runtime behavior gap was demonstrated within the current contract. This checkpoint is **coverage-only**.

## Paths

- **Changed test:** `apps/api/tests/Feature/Site/SiteRfiTest.php` — added direct assertions that an issued answer is version 1 and database update and delete attempts are rejected while the issued row remains.
- **Checkpoint report:** `docs/superpowers/plans/2026-11-08-site-rfi-issued-records-report.md`.
- **Reviewed source paths:** `apps/api/app/Modules/Site/Services/AnswerSiteRfi.php`, `apps/api/app/Modules/Site/Services/ReadScopedSiteRfi.php`, `apps/api/app/Modules/Site/Services/SubmitSiteInspection.php`, `apps/api/database/migrations/2026_10_27_160000_create_site_rfi_tables.php`, `apps/api/tests/Feature/Site/SiteRfiTest.php`, `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` (including daily-report correction coverage), `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php`, `specs/071-site-rfis/spec.md`, `specs/071-site-rfis/tasks.md`, and `specs/123-site-e05-issued-record-version-review/spec.md`.

## Checks and test disposition

- `php -l apps/api/tests/Feature/Site/SiteRfiTest.php` — passed; no syntax errors.
- `git diff --check -- apps/api/tests/Feature/Site/SiteRfiTest.php` — passed.
- **Added regression coverage:** answer version remains 1; update and delete are rejected by the database immutability rules.
- **Not run by request:** all PHPUnit/API, browser, contract, static-analysis, formatting, and build tests/checks. No claim of passing behavioral tests is made in this checkpoint.

## Remaining acceptance limits

- E-05 and BA-E11/BA-E12/BA-E13 remain open. No status was changed and E-05 is not claimed complete.
- Whether a formal Consultant answer can be superseded/reissued, and how old answers affect reinspection eligibility, still needs an owner/product contract decision before implementation.
- Full Site integration, bulk verification, authenticated presentation acceptance, and Owner review remain outstanding. The new test has not been executed and is deferred to the requested bulk pass.
