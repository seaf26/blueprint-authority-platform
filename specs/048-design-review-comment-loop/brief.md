# Design review comment loop — BA-D07 to BA-D09

**Task:** Implement the Design comment, response, resolve, close, and dispute loop.
**Current revision:** `8e46720` plus this follow-up.
**Authority:** Approved Design module plan (DES-01); stories BA-D07, BA-D08, BA-D09; current Design API/event contracts and role vocabulary.
**Owned files:** Design API module, its migrations/tests/routes, Design OpenAPI/schema/fixtures/validator, task evidence.
**Dependencies:** PL-01 identity/grants and appointment contracts; Design drawing/revision/transmittal runtime; Controlled Evidence exact FileVersion lookup.

## Acceptance checks

- An assigned Owner Technical Reviewer can raise a non-empty Major or Minor comment against a revision in an issued/received transmittal. The comment snapshots project, discipline, drawing and exact revision context, reviewer and assigned Consultant Engineer.
- The Consultant Engineer can append responses without deleting earlier cycles and can link only a correcting revision for the same project, drawing and discipline.
- A comment can become Resolved only after both a non-empty response and exact correcting revision are present. The assigned Owner reviewer can close a resolved comment or dispute it with an explanation; a consultant, unassigned reviewer, or out-of-scope actor cannot close it.
- Every state change is version-checked and commits the comment history, audit and a Communications outbox event in one MySQL transaction. Outbox events do not trigger real delivery.
- Project/scope and guessed-ID denial tests prove no cross-project comment or revision facts are exposed.
- Contract schemas and fixtures describe the implemented request/response/event shapes; web presentation is a later dependent slice.

## Explicit boundaries

- Review SLA/calendar behavior is not added.
- Notification recipients are derived from the assigned account and emitted as internal events only; delivery channels and templates remain unresolved.
- No CAD viewer/provider behavior, public URLs, exports, automatic comment closure, or automatic approval is added.
- Technical sign-off, CEO decision, freeze, and all-five tender gate remain separate follow-up work.

## Required verification

API focused and full tests, PHPStan, Pint, contract validation/fixtures, and `git diff --check`. SQLite tests do not prove MySQL concurrency; report MySQL integration status separately.

## Follow-up coding checkpoint — D-04 comment command retry identity

- **Base revision:** `8e46720` on `dev`.
- **Follow-up owned files:** `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/comments/[commentId]/comment-actions.tsx`, `apps/web/scripts/design-comment-localization.test.mjs`, and the response lifecycle regression in `apps/api/tests/Feature/Design/DesignTransmittalTest.php`.
- **Gap:** a response/resolve/close/dispute command ID lived only in the mounted comment action component. After a committed command with a lost receipt and a page reload, retrying the same input could generate a fresh ID and repeat an append-only response.
- **Implemented:** the tab now retains the command ID under an exact project/comment/action plus hashed-payload/version key. Session storage contains only the command ID; the payload hash and pinned versions are in the key, and the authored response, dispute explanation, and evidence identifiers are not stored. The exact prior command/version is reused for a matching retry; changed payload receives a different key. Storage is cleared only after the BFF confirms a recorded or replayed command. EN/AR presentation and API authorization/version rules are unchanged.
- **Regression sources:** the web source regression covers hashed, scoped retry identity, payload-free session storage, exact-version replay, and receipt-only cleanup. The MySQL lifecycle regression now asserts same-command replay returns the original single response cycle and changed payload reuse is rejected without a second response.
- **Verification:** targeted `./vendor/bin/pint tests/Feature/Design/DesignTransmittalTest.php` passed; `git diff --check` passed. No tests, lint, typecheck, build, contract validator, or browser walkthrough were run. Include reload/lost-receipt and EN/AR behavior in the coordinated Design/Web/API verification. D-04 remains unverified.

## Follow-up brief — D-04 mandatory correction traceability

- **Owned files:** Design response controller/service/repository, `DesignTransmittalTest.php`, Design phase OpenAPI, the Design contract regression source, this brief, and the D-04 verification checkpoint. Keep the response column nullable for historical rows; do not backfill or rewrite existing responses. Do not alter Resolve authority or other review policy.
- **Requirement:** every newly recorded Consultant response must link to the exact eligible correcting revision for the reviewed project, drawing, and discipline. The server response continues to identify its author and recorded time. Missing or explicit null correction input must be rejected before any response, comment version/state, audit, or outbox write.
- **Checks:** `git diff --check`, PHP/JavaScript syntax parsing, and parser-only contract syntax checks only. Defer tests, validators, lint, typecheck, build, database, and browser checks to the coordinated bulk pass.

## Follow-up coding checkpoint — D-04 response item contract alignment

- **Base revision:** `a6b2cbb` on `dev`.
- **Owned files:** `contracts/schemas/design-contracts.schema.json`, `contracts/fixtures/design.fixture.json`, `contracts/scripts/validate-design.test.mjs`, `apps/api/tests/Feature/Design/DesignTransmittalTest.php`, and this checkpoint.
- **Finding:** response-item contract examples omitted their own `correctingRevisionId` and relied on a comment-level value; missing/null API assertions did not pin audit/outbox counts.
- **Change:** require the response-item correction field in the shared schema, nullable only for historical records; add each fixture response's exact correction ID; regress item-level linkage; assert unchanged write counts/state/version for missing/null requests and nonempty `recordedAt` for a recorded response. Runtime behavior remains unchanged.
- **Checks:** `git diff --check`, PHP/JavaScript syntax parsing, and JSON parsing only. Tests, validators, lint, typecheck, build, database, and browser checks remain deferred to the coordinated bulk pass. Preserve `tmp/`; D-04 remains open.
