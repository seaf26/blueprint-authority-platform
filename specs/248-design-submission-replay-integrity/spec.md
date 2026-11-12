# Design drawing submission replay source integrity

## Purpose

The immutable drawing submission row is the command's durable receipt, but replay must not silently report success if the audit or transition event that recorded the original command is missing or inconsistent.

## Contract

- A retry rechecks the current authenticated account, company, Design role, appointment, discipline assignment, freeze state, exact project/drawing/revision, and original immutable FileVersion before returning a receipt.
- The submission row must match the retry's actor, company, role, command fingerprint, revision, FileVersion, business version, and concurrency version.
- Exactly one matching `design.drawing.submit` audit must identify the same project, revision, account, company, submission ID, and source FileVersion.
- Exactly one matching outbox event must match the submission event ID, aggregate, scope, source record/version, actor/role, command causation, transition, and exact evidence reference.
- Missing or altered source history returns a generic `SOURCE_UNAVAILABLE` response; the retry creates no replacement receipt, audit, or event.
- A normal exact retry continues to return the immutable historical result. New submission behavior and later review/sign-off transitions are unchanged.

## Acceptance evidence

- MySQL regression source covers a valid replay, replay after a later sign-off advances the revision, changed command reuse, corrupted transition payload, and missing audit source, checking that replay failures add no records.
- The repository adapter owns audit/outbox reads; the service continues to own current authority and workflow decisions.
- API/MySQL verification and independent review are deferred to the coordinated bulk pass. No checks are claimed as passed here.
