# Design comment assignment notices

## Task brief

- **Task:** PL-16 / D-02 continuation — surface newly raised drawing comments to their assigned Consultant Design Engineer.
- **Base:** `05971cc` on `dev`.
- **Source:** exact `design.comment.raise` transition and comment record.
- **Audience:** the assigned active engineer with current project appointment, discipline access, and `design.comment.respond` permission.
- **Data:** synthetic project and accounts from `DesignTransmittalTest`; no credentials or external effects.
- **Verification:** add regression sources during implementation; defer execution and full contract/UI checks to the coordinated bulk pass.

## Acceptance

1. Raising a comment writes a persistent project notification in the same transaction as its initial history, audit, and transition outbox event.
2. The notification is tied to the exact transition event, comment ID, and initial business revision.
3. List/open re-resolve the exact project comment, current open state, current assigned engineer, active account, Design appointment, discipline, and action permission. Stale or inaccessible notices are suppressed.
4. The projection contains only a fixed notice code and a same-project comment detail path; no comment text, drawing file, or evidence bytes are included.
5. The project Design panel renders localized English and Arabic copy and opens the scoped comment record.

## Limits

No email, reassignment command, automatic comment response, or new authority is introduced. Subsequent review-cycle notices remain a separate continuation.
