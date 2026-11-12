# Independent verification — Tender second-bidder local preview

## Result

No blocking defect was found in the reviewed second-bidder path.

- The existing preview Contractor remains on its original registration, submitted qualification attempt without a decision, and open draft. The new fixture uses separate deterministic company, account, registration, attempt, draft/receipt, files, and grant IDs.
- Both new grants are Tender scoped to the intended local project and package. The Estimator has the existing document/status/addendum-acknowledgement/bid-submit permissions; no opening or financial-opening permission was added.
- The new Pass attempt is tied to package business version 1, registration business version 1, and the configured requirements ID. Its six evidence kinds match the seeded configuration; each pin, attempt-evidence row, stored file version, and Pass decision evidence reference uses the same file and scope. Registration record version 2 is consistent with the recorded evaluation transition.
- The second company is added to the current Addendum 1 recipient set and has a company-specific acknowledgement for addendum version 1 and package version 1.
- The technical file and CV are tender/company scoped to the submitted draft. The bid receipt points to that draft and registration, includes exact technical evidence and a named team member/CV version, and uses server-recorded time with business and record version 1.
- The sealed-bid schema permits a null financial reference. The BFF parser already accepts nullable financial IDs; the server read repository now preserves null. The page displays the receipt without an empty-envelope indicator and hides revision controls unless a financial envelope exists. Production submit/revise routes and services still require a UUID financial-envelope ID, so this fixture does not make an empty envelope submit-ready.
- The local Contractor shortcut remains gated by development mode, configured local preview password, and a local host/API base. No production identity or credential value was introduced.

## Idempotency observation

Top-level deterministic registration, attempt, decision, acknowledgement, draft, and receipt rows validate their key ownership/version facts when already present. Some child rows are only checked for an existing natural key before insertion (recipient, qualification evidence, draft evidence/team, sealed evidence/team); their stored payload is not compared on rerun. These tables are immutable, so this does not overwrite existing history, but a conflicting pre-existing child could leave the preview incomplete without the seeder rejecting it. Bulk seeded-state verification should check these rows; a future hardening change can make those child checks fail closed.

## Checks

- PHP syntax: `php -l` on the local Tender preview seeder, sealed-bid repository, and new source regression — all passed.
- JavaScript syntax: `node --check` on the preview-login resolver, login flow, and preview-login regression source — all passed.
- Scoped `git diff --check` over the implementation paths — passed with no output.
- No tests, seeders, API, database/MySQL, Redis, lint, typecheck, build, browser, or contract suites were run.

## Limits

This is source review plus syntax hygiene, not executed acceptance. In particular, the local seeded state was not loaded and the technical-review screen was not walked. The technical-only receipt is preview data using the existing nullable database field; production submission continues to require a financial envelope. No task status is changed or claimed complete.
