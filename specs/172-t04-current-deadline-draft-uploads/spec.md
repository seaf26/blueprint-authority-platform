# T-04 — current deadline for sealed-bid draft uploads

## Follow-up task brief — revision financial exact-cutoff regression

- **Task ID:** T-04 / TENDER-REVISION-FINANCIAL-DEADLINE-01.
- **Owned files:** this spec, `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`, and the full-completion plan.
- **Contract boundary:** the latest effective bid deadline is exclusive for evidence upload; preserve encrypted, opaque financial-envelope handling and all opening/amount/award boundaries.
- **Deferred checks:** no tests, database commands, lint, static analysis, contract validation, typecheck/build, or browser walkthrough; only whitespace/source inspection is allowed.
- **Base revision:** `fa6a295` on `dev`.
- **Next dependency:** include the regression in the coordinated Tender/MySQL bulk verification and independent review.

## Local synthetic preview checkpoint — 2026-11-09

- **Status:** implementation/source-regression checkpoint only. No seed, test, browser, lint, typecheck, migration, or validation command was run.
- **Preview fixture:** a distinct local Contractor account (`preview.qualified-contractor@example.test`) is isolated from the existing awaiting-review bidder. It has a submitted registration, immutable prequalification evidence and explicit `Pass` decision, current Tender-scoped grants, and acknowledgement of the current package/addendum version.
- **Receipt path:** the fixture provides a submitted technical-only historic sealed-bid record with technical evidence, named-team CV evidence, and a server-timed immutable receipt. The authenticated own-bid projection and EN/AR receipt presentation accept its null financial-envelope reference. The revision workspace now remains available for this record and requires upload of a new encrypted financial envelope before revision submission.
- **Financial boundary:** no financial envelope, amount, price, financial file, ciphertext, key, download, export, opening, or financial-read capability is seeded or exposed. The production `SubmitSealedTenderBid` command remains unchanged and still requires its authorized encrypted Tender financial envelope before a normal runtime submission can succeed.
- **Regression source:** the local-preview seeder safety test asserts the isolated qualified/acknowledged fixture and no financial-envelope/opening seed; the web Tender source regression asserts that the receipt is preserved and localized when `financial_envelope_id` is null. T-04 remains open pending the deferred bulk verification and Owner review.

## Implementation checkpoint — 2026-11-09

- **Task / owned surface:** T-04 Contractor own-bid read, current-deadline projection, OpenAPI/JSON contract, typed BFF adapter, and focused Tender regressions. Existing unrelated dirty work and `tmp/` remain preserved.
- **Required contracts:** `ReadMySealedTenderBid`, `MySealedTenderBidEnvelope`, current deadline-version history, and the authenticated own-bid adapter. The projection remains company-scoped and excludes financial amounts, ciphertext, keys, storage metadata, opening, scoring, ranking, award, LOA, email, and Contracts handoff.
- **Confirmed gap:** API already returned own draft-team, sealed-team, and revision facts, but `MySealedTenderBidEnvelope` rejected them. The projection also omitted the append-only `deadline_version` needed to identify the authoritative current deadline alongside its server-resolved timestamp.
- **Change:** return `revision.deadline_version`; accept and type the existing company-only team/revision fields in the BFF and synchronized contracts. No submission, upload, deadline-extension, encryption, or financial-envelope behavior changed.
- **Red checks observed:** `node --test scripts/tender-sealed-bid-ui.test.mjs` rejected a valid own-bid response as `unavailable`; `node --test --test-name-pattern='T-04: own sealed-bid reads' scripts/validate-tender.test.mjs` rejected the same response because OpenAPI did not permit `draft_team_members`, `team_members`, or `revision`.
- **Green checks:** focused web regression, full Tender contract test file, web typecheck, OpenAPI lint, PHP syntax checks, and `git diff --check` passed. The focused Laravel lifecycle command remains blocked locally by `SQLSTATE[HY000] [2002] Connection refused` for `127.0.0.1:3306` / `blueprint_authority_platform_test`.
- **Next dependency:** restore the synthetic local MySQL test service, rerun the focused Tender lifecycle coverage, then complete the broader deferred Tender/API and authenticated EN/AR walkthrough gates. T-04 remains open.
- **Follow-up contract alignment:** `SealedBidCommand` already required `package_version`, but the BFF/API submit path omitted and rejected it. The route, typed BFF, Contractor command, controller, and service now require it; the service includes it in the idempotency fingerprint and rejects a value that is not the locked current package business version. A focused BFF regression was observed red at `422` before the change and green afterward. The MySQL-backed API regression for a stale declared package version remains blocked by the same local database refusal.

## T-04 / BA-T10 sealed own-receipt disclosure regression — 2026-11-12

- The existing company-scoped own-bid GET returns the submitted receipt and opaque financial-envelope ID without reading the envelope contents. Its API regression now rejects financial amounts/prices, ciphertext/key identifiers, and storage locators in the response.
- No API shape, financial storage, decryption, opening, email, or bid-submission behavior changed. The strengthened API regression is deferred to the coordinated test batch; T-04 remains open.

## T-04 exact extended-deadline cutoff regression — 2026-11-12

- The exact-latest-deadline regression already rejects technical, encrypted-financial, and named-team CV uploads. It now compares pre/post Controlled FileVersion and upload-receipt counts and private object-store contents, in addition to the existing draft, encrypted-envelope, and team-member assertions.
- This closes a regression-source gap only; upload/deadline behavior and the sealed financial boundary did not change. The test remains deferred to the coordinated API batch; no tests were run for this checkpoint.

## T-04 revision-financial exact-cutoff regression — 2026-11-13

Added a source regression for `revision_financial`, the remaining Tender evidence-upload path without an exact-latest-deadline assertion. With a synthetic submitted bid, the test posts a replacement envelope at the exact effective cutoff and requires the existing `TENDER_WINDOW_CLOSED` outcome with no new Controlled FileVersion, upload receipt, encrypted envelope, bid revision, or stored object. The service already enforces this cutoff; no runtime or financial behavior changed. Tests and quality suites remain deferred to the coordinated Tender/MySQL pass.

## Latest authorized deadline consistency review — 2026-11-16

- The deadline-extension source of truth is the highest `business_version` in `tender_bid_deadline_versions`, falling back to `tender_prequalification_configurations.bid_deadline` when no extension exists. The Owner extension command appends a later version while holding the Tender package lock.
- Source review covered initial technical and encrypted-financial uploads, named-team CVs, revision technical and encrypted-financial uploads, initial sealed-bid submission, sealed-bid revision, and Contractor alternative creation/evidence/submission. Each applicable path checks the current server-resolved deadline; Contractor requests do not choose a deadline or deadline version. A stale snapshot remains eligible before the latest exclusive cutoff and is denied at/after it.
- Added a deferred synthetic regression in `TenderAlternativeOptionsTest` covering creation, evidence upload, and submission against the latest extension at its exact cutoff, with no alternative/evidence/event/audit/outbox or base-receipt mutation. The existing `TenderIssuedDocumentsReadTest` source already covers exact-latest cutoff denial and no-write behavior for draft technical/financial/CV uploads, revision technical/financial uploads, and initial sealed-bid submission; `TenderAddendumBidRevisionTest` covers revision cutoff and immutable replay.
- Financial-envelope ciphertext remains confined to the existing encrypted intake/storage path. Deadline extension, Contractor status, and own-bid reads do not read or expose financial content; sealed receipts and evidence pins remain immutable. No runtime or contract changes were indicated by the review.
- No tests, lint, typecheck, static analysis, contract validation, build, or browser checks were run. The new regression is deferred to the coordinated Tender/MySQL pass; T-04 remains open.

## T-04 / BA-T09 sealed receipt immutability regression — 2026-11-12

- The Tender migration already prevents updates/deletes to sealed bid and evidence history. `TenderIssuedDocumentsReadTest::test_sealed_bid_receipt_immutably_binds_the_exact_financial_envelope` now attempts receipt and evidence-pin mutations/deletions, asserts that each database error contains `immutable`, and confirms the original financial-envelope and technical FileVersion pins remain intact.
- This closes a regression-source gap only. No migration, bid command, encryption, opening, email, or financial-read behavior changed; the focused test remains unrun pending coordinated verification.

## Owner deadline-extension UI checkpoint — 2026-11-08 (historical state)

- Added a localized Owner Procurement Manager form to the role-scoped Tender status page. It submits the current package business version and bid-deadline version with a later date, reason, CSRF/origin checks, and an idempotency key through the existing same-origin route.
- The Owner status projection now carries only the two versions needed for that command; OpenAPI, JSON schema, dashboard parser/types, and the API regression source are aligned. No bidder, financial, or opening data was added to that read model.
- Added a same-origin, role-scoped upload path for a new technical FileVersion bound to the bidder's current sealed bid. The Contractor can append a technical revision while reusing the exact originally submitted financial envelope; the named team remains unchanged. The screen states this boundary and displays the revision receipt returned by the server.
- **Historical limitation, superseded 2026-11-11:** the original UI exposed revision controls only when the submitted bid already had a financial envelope. The encrypted-envelope table and API now support immutable `revision_financial` uploads bound to the exact current bid, but that condition still prevented a technical-only historic bid from reaching the new upload flow. The follow-up below removes that presentation gap. T-04 remains open pending bulk verification and review; official opening and price access remain disabled.
- These source changes are unverified pending the agreed bulk pass. Do not close T-04 until the supported technical-only revision and deadline flows pass verification and the Owner reviews them.

## Dashboard-flow checkpoint — 2026-11-08

- **Task:** T-04 Tender bidder and Owner deadline flows; implementation checkpoint only.
- **Owned paths:** the existing Tender bid dashboard page/action component, localized dashboard dictionaries, same-origin Tender BFF adapters and route handlers, and focused source regressions. API storage, encryption, opening, scoring, pricing, team roster revisions, email, award, LOA, seeds, deployments, and unrelated dirty work are excluded.
- **Current gap:** the API already provides immutable bid revision (`POST /api/v1/tenders/{tenderId}/bid-revisions`) and append-only deadline extension (`POST /api/v1/tenders/{tenderId}/commands:extend-deadline`), but the dashboard has no BFF adapters/routes/forms for either. The existing own-bid read model lacks the current sealed bid/head identity and deadline-version facts needed to form the revision and extension commands safely.
- **Proposed read shape:** extend only the authenticated own-bid projection with opaque current-bid identity/version and current deadline/version fields. It must continue to exclude financial values, ciphertext, keys, storage metadata, opening state, and rival data. A submitted bid exposes its sealed team as read-only; a revision accepts only a new technical FileVersion selector and a new Tender-owned encrypted financial-envelope selector, retaining the existing sealed team without a team-revision input.
- **Contract command shapes:** revision sends `expected_concurrency_version`, `business_version`, `current_bid_id`, `current_bid_version`, `package_version`, `technical_file_version_id`, and `financial_envelope_id`; deadline extension sends `expected_concurrency_version`, `business_version`, `deadline_at`, and `reason`, both under an Idempotency-Key. No new economic, price, financial-open/read, or email contract is introduced.
- **Acceptance for this checkpoint:** (1) current qualified Contractor Estimator can upload new exact technical and encrypted-financial evidence through the existing upload path, acknowledge outstanding addenda, and append a pre-deadline immutable revision using current server read facts; (2) current Owner Procurement Manager can append a strictly later deadline while the current window is open with a reason; (3) each same-origin mutating route verifies trusted origin, CSRF token, authenticated session, exact JSON/multipart shape, UUID/version inputs, and idempotency key; (4) English and Arabic dashboards expose denied/loading/empty/error-capable state without revealing financial material; (5) revision does not create or change a team roster/CV; (6) no email is sent.
- **Required API read addition:** `ReadMySealedTenderBid` must expose only the authenticated company’s current `bid_id`, `bid_version`, `bid_record_version`, `current_deadline_at`, and `deadline_version` after the bid is submitted. Owner deadline extension needs a separate role-scoped read of the current package/deadline versions because the existing bidder-only projection must not be broadened to Owner access.
- **Required source coverage:** add API regressions for the two safe read projections and web source regressions for malformed BFF payloads, stale/revoked/closed outcomes, localized rendering, and the two command shapes. All execution remains deferred to the agreed full Tender verification batch.
- **Unresolved completion gates:** authenticated EN/AR browser walkthrough, API/MySQL lifecycle checks, contract validation, web lint/typecheck/build, and Owner review remain required. T-04 cannot be marked Done at this checkpoint.

- **Task:** T-04 / PL-09 — preserve the already-approved sealed-bid close boundary for draft evidence uploads.
- **Status:** implementation checkpoint only; open pending the requested bulk verification and Owner review.
- **Current revision:** existing dirty worktree; unrelated tracked and untracked work is preserved.

## Authority and boundary

- `contracts/openapi/phases/tender.yaml` defines `extendTenderBidDeadline` as an append-only later deadline while the current window is open. `submitSealedTenderBid` accepts evidence only strictly before the authoritative deadline.
- `specs/006-tender-contracts/spec.md` requires exact package/company/version/deadline facts and pre-opening non-disclosure. Financial opening and scoring stay closed without an approved opening method.
- This slice uses the existing Tender-owned deadline-version history only. It does not change OpenAPI, migrations, tables, seeders, web routes, file downloads, opening, pricing, ranking, approval, email, signatures, award, or LOA behavior.

## Exact acceptance

1. When a valid current `tender_bid_deadline_versions` record extends the original deadline, an authorized qualified Contractor Estimator may upload technical evidence, the existing encrypted financial envelope, and named-team CV evidence strictly before that current deadline, even if the original configured deadline has passed.
2. Each upload path rechecks that same current deadline immediately before its write. At or after the latest deadline, it remains fail-closed with the existing `TENDER_WINDOW_CLOSED` outcome and creates no Controlled FileVersion, upload receipt, draft record, encrypted envelope, or stored object.
3. The change does not modify the sealed financial boundary: financial bytes remain encrypted Tender-owned ciphertext; no financial value, ciphertext, download, decryption, opening, minutes, recommendation, award, or LOA interface is added.
4. Existing authorization, qualification, registration, draft, idempotency, and immutable-evidence guards remain in place.
5. A source regression covers all three upload kinds in the extended window using synthetic data.

## Current behavior and demonstrated gap

`SubmitSealedTenderBid` and `ReviseSealedTenderBid` already resolve the latest append-only deadline version before deciding whether the window is closed. `UploadSealedTenderBidEvidence`, however, checked only `tender_prequalification_configurations.bid_deadline` in five paths: technical initial authorization and final write recheck, team-CV initial authorization and final write recheck, and encrypted financial intake.

Therefore, after a legitimate extension, final submission could still be open while a Contractor could not stage the technical file, financial envelope, or required CV evidence. This is a lifecycle inconsistency, not a new business rule.

## Null-envelope revision UI correction — 2026-11-11

The authenticated own-bid shape already permitted a submitted technical-only record with `financial_envelope_id: null`, and the API supported adding an exact encrypted `revision_financial` envelope. The UI incorrectly hid the revision section unless the original envelope existed. It now shows the section for any current submitted bid, marks a new financial envelope required when there is no existing one, keeps replacement optional when one is already pinned, and reports the correct missing-file state. English and Arabic copy explain that the new envelope remains sealed. Deferred source regression was added; no tests or browser walkthroughs were run. T-04 remains open for the coordinated verification pass.

## Dependencies, fixtures, and owned files

- Existing API behavior: `ExtendTenderDeadline`, `SubmitSealedTenderBid`, `ReviseSealedTenderBid`, and `UploadSealedTenderBidEvidence`.
- Existing synthetic test fixture: `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` creates a published Tender, current passed contractor registration, scoped Contractor Estimator grant, and a non-secret in-memory configured Tender envelope key. Its deadline-version row is synthetic and does not create a reusable preview account.
- Existing public contract fixture: `contracts/fixtures/tender.fixture.json` models opaque `financialEnvelopeId`; it is contract-only and is not a runtime seed.
- Local browser preview roles are not changed. The optional Contractor preview account must continue using its existing registration/grant flow; no credentials are recorded here.
- Owned files: this spec, `UploadSealedTenderBidEvidence.php`, and the existing Tender feature regression.

## Deferred bulk verification

No executable checks are run at this checkpoint. Defer the following until the full batch:

- focused Tender MySQL lifecycle test for the new regression and adjacent sealed-bid tests;
- full Tender/API suite, Pint, PHPStan, and contract/OpenAPI validation;
- web lint/typecheck/build and authenticated English/Arabic browser walkthrough;
- route/diff checks confirming no financial read/decrypt/opening surface.

## Unresolved decisions and completion gate

Key rotation and retention, official opening/decryption authorization, attendance and minutes legal effect, financial scoring, recommendation, signature, award/LOA, provider activation, email delivery, and deployment remain unselected or out of scope. T-04 remains open until the deferred checks pass and the Owner reviews the exact result.

## Own-bid sealed-envelope projection — 2026-11-10

The Contractor's own-bid status projection needs only the financial envelope's opaque ID. Its repository lookup now selects that ID alone, keeping ciphertext, nonce, and authentication tag out of this read path. The public response remains unchanged and exposes no financial content. A deferred SQL-projection regression asserts the selected column; T-04 remains open pending bulk verification and role walkthrough.

## Optional encrypted financial replacement on bid revision — 2026-11-11

- **Gap:** the bid-revision command accepts an exact financial-envelope selector, but the upload path allowed only one encrypted envelope per bidder and rejected all uploads after submission. The Contractor could revise technical evidence only by reusing the original financial envelope.
- **Implemented:** the authenticated evidence upload path now accepts `revision_financial` with the bidder's own current bid ID. The API rechecks current identity, qualification/document access, scoped Estimator authority, registration, current deadline, current bid, and addendum acknowledgements in the write transaction. Bytes are encrypted using the existing Tender cipher and stored as a new immutable envelope linked to that exact bid and draft. A same-command retry must match both content digest and revision target. The revision command requires the selected envelope to be linked to the same draft, Tender, project, company, registration, and (when it is a replacement) bid.
- **History and visibility:** the prior envelope is retained unchanged. Each revision may keep its current sealed envelope or select a new encrypted replacement. No endpoint returns ciphertext, plaintext, nonce, authentication tag, amount, or key; upload replay reads select envelope metadata without loading ciphertext. No opening or evaluator access was added. The own-bid projection continues to expose only the selected opaque envelope ID.
- **Submission query boundary:** selecting an envelope for initial submission now reads only the opaque ID and ownership tuple. It rejects a revision-bound envelope on initial submission and never loads ciphertext, nonce, or authentication tag into the submission service.
- **UI:** Contractor own-bid page now offers a localized optional replacement upload. The bid revision continues to preserve its original named team and can be submitted with either the prior sealed envelope or the new opaque selector.
- **Regression sources:** the Tender MySQL feature source covers a new encrypted envelope, ciphertext not containing the submitted plaintext, idempotent replay, immutable retention of the original envelope, binding the new envelope to the revised bid, and metadata-only envelope selection during initial submission and retry/revision processing. Web source regressions cover exact bidder binding and the optional EN/AR UI. They remain unexecuted for the coordinated bulk verification.
- **Current limits:** financial key rotation/retention, opening/decryption, price review, award and LOA remain gated. T-04 remains open pending bulk verification, role walkthrough, and review.
