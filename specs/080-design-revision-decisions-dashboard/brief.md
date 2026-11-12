# Design revision decision dashboard

## Status

Local working feature. The sign-off and CEO decision controls are implemented and checked; the wider Design task remains open for end review.

## User-visible result

From a drawing's revision history, an assigned Owner Technical Reviewer can request sign-off for an evidence-backed draft. A separate Owner CEO can approve or reject a revision awaiting CEO decision. Rejection requires a reason. The page shows the current revision state. Owner CEOs with a current project-scoped approve or reject grant can open a project queue of pending, exactly signed-off revisions and jump to each exact revision history.

## Existing rules kept authoritative

- The API owns current grant, assignment, Major-comment, exact-version, and separation-of-duties checks.
- The browser submits only the exact drawing/revision IDs, displayed business and concurrency versions, and an idempotency command ID through the session-bound Next.js BFF.
- Sign-off, CEO decision, and five-discipline freeze remain separate workflow transitions.
- Rejection preserves the earlier sign-off; no legal signature or notification delivery is claimed.
- No storage paths, access tokens, or file bytes are returned to the browser by this slice.
- The queue is a read-only projection of project and discipline scope already authorized for CEO decisions. It does not issue grants or add decision commands; existing approve/reject endpoints remain authoritative.

## Dependencies

- `specs/050-design-technical-signoff/brief.md`
- `specs/051-design-ceo-decisions/brief.md`
- Existing scoped revision history and Design decision API.

## Out of scope

Changing Design API authority, grant vocabulary, revision evidence storage, freeze/G1 behavior, notifications, Autodesk viewing, or acceptance of the broader Design story.
