# T-04 current deadline consistency report

- **Task:** T-04 — confirm that draft evidence uploads, bid revision, and final sealed-bid submission enforce the latest authorized deadline.
- **Revision:** `5470a1d` (`feature/blueprint-completion`), with the existing dirty worktree preserved.
- **Decision:** No implementation gap found; added focused regression coverage only. T-04 remains open pending the deferred verification batch and Owner review.

## Finding

The API paths consistently resolve the latest append-only row in `tender_bid_deadline_versions`, falling back to the configured `bid_deadline` when no extension exists. Draft technical evidence, team CV, financial envelope, and revision technical uploads check the resolved value at authorization and/or the final write callback. `SubmitSealedTenderBid` and `ReviseSealedTenderBid` use the latest row before creating state. These checks reject when `now() >= deadline`, so the exact deadline is closed. The Owner extension command appends a new version and leaves the original configured deadline intact.

Submission and revision commands look up a matching prior idempotency command before applying the current-window check. A retry after close returns the original receipt without creating a second bid/revision, audit, or outbox event. The Contractor UI submits through the authenticated BFF and displays the server outcome; the API remains authoritative for close decisions.

Existing tests covered uploads after the original cutoff within an extension and a revision within an extension. They did not pin down exact latest-deadline behavior or successful submission/revision replay after close. No service or UI behavior change was needed.

## Paths changed in this checkpoint

- `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` — added checks for all three draft upload kinds at the exact latest deadline, new submission rejection at the exact extended deadline, and immutable submission receipt replay at close.
- `apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php` — added exact latest-deadline revision rejection plus prior revision replay assertions and single-write counts.
- `docs/superpowers/plans/2026-11-08-tender-current-deadline-report.md` — this task checkpoint.

The checkout already contained other user changes in the two test files and across the repository. Those were preserved and are outside this checkpoint.

## Rules preserved

- Append-only deadline history and the original configured deadline.
- Existing extension authority and project/Tender/company/registration scope checks.
- Exact inclusive close boundary (`now() >= current deadline`) for new uploads, submissions, and revisions.
- Idempotency replay returns the original immutable receipt without duplicate writes.
- Existing package, grant, qualification, registration, and evidence-version pins.
- Named-team/CV version pins and encrypted, opaque financial envelopes; no price or financial-envelope content was opened or exposed.
- No award, LOA, Contracts handoff, localization changes, provider effects, or external writes.

## Checks and verification

- `php -l apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` — passed.
- `php -l apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php` — passed.
- `git diff --check -- apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php` — passed.
- Tests were added but **not run**, as requested. Focused Tender/MySQL and bulk suite checks remain deferred.

## Remaining risks and gates

Runtime behavior and the new regressions remain unverified until the agreed Tender/API verification batch. T-04 also remains subject to the existing authenticated EN/AR walkthrough, contract validation, relevant lint/type/build checks, and Owner review. No completion claim is made.
