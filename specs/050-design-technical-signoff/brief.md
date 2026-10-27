# Task 050 — Exact-revision Design technical sign-off

## Goal

Implement the first runtime decision after Owner review: an assigned Owner Technical Reviewer records technical sign-off on one exact submitted revision.

## Confirmed requirements

- Use the approved Design contract and BA-D10: exact revision, current project-scoped `design.signoff.record`, assigned Owner Technical Reviewer, server time, actor and role in immutable audit/event evidence.
- Any Major comment on the drawing that is not Closed blocks sign-off. Minor comments do not block it.
- Sign-off advances the revision to Pending CEO Approval. It does not approve, freeze, or release the drawing.
- The sign-off is idempotent by command ID and committed atomically with audit and outbox event.

## Boundaries

- Does not decide SLA/calendar or close D-03.
- Does not implement CEO approve/reject, discipline freeze, all-five readiness, delivery of notifications, MySQL-provider validation or a legal signature.
- Does not expose private storage metadata.

## Verification required

Test the authorised assigned reviewer path, exact revision and replay, an unassigned actor denial, a Major-comment blocker, drawing/project mismatch, stale version, and the atomic audit/outbox effect. Run focused and full API checks, contracts/OpenAPI checks if changed, migration smoke and `git diff --check`.

## State

Implementation in progress in the existing local workcopy. No commit, push, merge or deployment.
