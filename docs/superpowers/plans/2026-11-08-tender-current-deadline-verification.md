# T-04 current deadline verification

- **Task:** Independent review of T-04 latest-deadline regression coverage.
- **Repository / branch:** `blueprint-authority-platform-pl14`, `feature/blueprint-completion`.
- **Revision:** `5470a1d`.
- **Scope reviewed:** `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`, `apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php`, and `docs/superpowers/plans/2026-11-08-tender-current-deadline-report.md`; production paths in `UploadSealedTenderBidEvidence`, `SubmitSealedTenderBid`, and `ReviseSealedTenderBid` only as needed.
- **State:** Existing dirty work and `tmp/` were preserved. No source/test fixes were made.

## Findings

- The evidence-upload boundary test exercises `technical`, `financial`, and `team_cv` with the test clock set exactly to the appended deadline version. Each expects `TENDER_WINDOW_CLOSED`; cleanup is in `finally`, and the test asserts no draft, financial-envelope, or team-member records were created.
- The submission boundary test appends a later deadline and attempts a new submission exactly at that value. It expects `TENDER_WINDOW_CLOSED` and asserts no bid, audit, or outbox record was created.
- The revision boundary test appends a later deadline, succeeds one second before it, rejects a new command at the exact deadline, and retries the successful command at close. It compares the replay's full `data` payload with the original receipt and checks only one revision was written.
- The submission replay test succeeds one second before the configured deadline and retries at that exact deadline. This fixture has no appended deadline row, so its configured deadline is also the latest authorized deadline. It compares the full response data and asserts one bid and one outbox row.
- Command keys are distinct between first attempts, new commands at close, and replay calls. `Carbon::setTestNow()` is reset in `finally` blocks. The extension IDs and command IDs are generated or test-specific, so they do not collide within these fixtures.
- The inspected service paths select the highest `business_version` deadline row with configured-deadline fallback and use an inclusive `now() >= deadline` close. Submission and revision resolve matching prior commands before their close checks, consistent with the replay assertions.
- No correctness finding requiring a fix was identified in this scoped review. Runtime behavior remains unverified because tests were explicitly deferred.

## Commands and results

- `git status --short --branch` — branch is `feature/blueprint-completion`; many pre-existing dirty and untracked paths are present, including `tmp/`. Preserved.
- `git remote -v` — inspected repository remotes; no remote action taken.
- `git status --short -- <two test paths> <report path>` — the two tests are modified and the task report is untracked, matching the scoped review targets.
- `cat AGENTS.md` — project instructions loaded.
- `cat docs/superpowers/plans/2026-11-08-tender-current-deadline-report.md` — reviewed task report.
- `sed -n '600,740p' apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` — inspected the three upload boundary test, submission replay test, and latest-deadline submission rejection test.
- `sed -n '270,330p' apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php` — inspected revision-before-close and exact-close/replay cases.
- `sed -n '50,165p' apps/api/app/Modules/Tender/Services/SubmitSealedTenderBid.php` and `sed -n '40,130p' apps/api/app/Modules/Tender/Services/ReviseSealedTenderBid.php` — confirmed latest-row lookup, close comparison, and prior-command lookup order.
- `rg -n -C 2 'currentBidDeadline|deadline_at|greaterThanOrEqualTo|idempotency|commandFingerprint|existing' apps/api/app/Modules/Tender/Services/UploadSealedTenderBidEvidence.php apps/api/app/Modules/Tender/Services/ReviseSealedTenderBid.php` — checked upload deadline checks across evidence paths and the revision replay path.
- `php -l apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` — passed: no syntax errors.
- `php -l apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php` — passed: no syntax errors.
- `git diff --check -- apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php` — passed with no whitespace errors.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-tender-current-deadline-verification.md` — no whitespace diagnostics; exit 1 is expected because this new untracked file differs from `/dev/null`.

## Tests left unrun

No PHPUnit, integration, MySQL, or bulk test command was run. Runtime assertions remain deferred to the agreed bulk verification phase. T-04 is not marked complete.
