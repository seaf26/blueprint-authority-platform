# Design review comment loop — BA-D07 to BA-D09

**Task:** Implement the Design comment, response, resolve, close, and dispute loop.
**Current revision:** `eacc924` plus preserved local work (uncommitted).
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
