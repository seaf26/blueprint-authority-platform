# T-02 expiry-rule independent verification

- **Review scope:** Exact per-category expiry acceptance in `specs/060-tender-qualification-runtime/brief.md` (2026-11-07 checkpoint); current Tender upload/submission behavior; and only the requested changed paths: `TenderPrequalificationEvidenceUploadTest.php`, `TenderPrequalificationSubmissionTest.php`, and `2026-11-08-tender-expiry-rule-report.md`.
- **Checkout:** `feature/blueprint-completion`, HEAD `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`; GitHub remote `https://github.com/seaf26/blueprint-authority-platform.git`. The checkout was already extensively dirty. Existing changes and `tmp/` were preserved.
- **T-02 status:** This verification does not claim T-02 complete. Its expiry acceptance is a scoped checkpoint; the task brief still defers bulk verification and Owner review, and the broader T-02 dependencies remain open.

## Findings

- **Production behavior confirmed by source inspection:** `TenderPrequalificationConfiguration::expiryRequirementsFor` validates a boolean map keyed exactly to the package's required evidence kinds and treats a legacy null map as all optional. Upload and submission obtain that map from the configuration joined to the requested Tender. Both reject a missing date when that category is `true`; both reject any supplied date before the current calendar day, including when the category is `false`.
- **Upload tests:** The fixture configures `companyRegistration` as expiry-required and `projectHistory` as optional, with allowed PDF formats for both. The focused test asserts required/missing rejection, required/past rejection, optional/past rejection, and successful optional/missing upload. Invalid requests use distinct idempotency keys and are asserted before the successful upload; the database count of one file version matches the single successful create. `RefreshDatabase` isolates fixture state per test.
- **Submission tests:** Required/missing is rejected before attempt creation. The optional/past regression turns off all category requirements, seeds the first category with a past date, and asserts the expired error, zero attempts, and zero outbox messages. The existing successful exact-version submission test seeds a valid date for required `companyRegistration` and null dates for the other optional categories, demonstrating optional/missing acceptance at submission. Each test uses fresh database state and unique command IDs.
- **Defects/fixes:** None confirmed in the requested scopes; no fixes were needed.

## Commands and results

- `git status --short --branch` — confirmed `feature/blueprint-completion` with pre-existing dirty work; no changes were reset, cleaned, stashed, or overwritten.
- `git branch --show-current` — `feature/blueprint-completion`.
- `git remote -v` — GitHub fetch/push remote is `https://github.com/seaf26/blueprint-authority-platform.git`; local `origin` points to `/Volumes/M2/HomeData/Desktop/Construcation Project/blueprint-authority-platform`.
- `git rev-parse HEAD` — `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- `php -l apps/api/tests/Feature/Tender/TenderPrequalificationEvidenceUploadTest.php` — passed, no syntax errors.
- `php -l apps/api/tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` — passed, no syntax errors.
- `git diff --check -- apps/api/tests/Feature/Tender/TenderPrequalificationEvidenceUploadTest.php apps/api/tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` — passed with no whitespace errors in the tracked test paths.
- `if rg -n '[ \t]+$' docs/superpowers/plans/2026-11-08-tender-expiry-rule-report.md docs/superpowers/plans/2026-11-08-tender-expiry-rule-verification.md; then exit 1; else echo 'No trailing whitespace in the two report files.'; fi` — passed; no trailing whitespace.

## Deferred verification

No tests or broader checks were executed. In particular, both Tender feature suites remain unrun as required for the later bulk verification. No Notion or status changes, commits, pushes, deployments, journal entries, or unrelated edits were made.
