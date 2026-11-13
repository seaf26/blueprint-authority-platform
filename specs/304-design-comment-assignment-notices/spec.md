# Design comment lifecycle notices

## Task brief

- **Task:** PL-16 / D-02 continuation — surface comment assignment, return, and Consultant correction review actions to the current responsible party.
- **Base:** `05971cc` on `dev`.
- **Source:** exact `design.comment.raise`, `design.comment.resolve`, or `design.comment.dispute` transition and comment record.
- **Audience:** the exact active Owner Reviewer or Consultant Engineer assigned to the current comment action, with the matching project appointment, discipline scope, and action permission.
- **Data:** synthetic project and accounts from `DesignTransmittalTest`; no credentials or external effects.
- **Verification:** add regression sources during implementation; defer execution and full contract/UI checks to the coordinated bulk pass.

## Acceptance

1. Raising a comment writes a persistent assignment notice in the same transaction as its initial history, audit, and transition outbox event.
2. A Consultant resolving a corrected comment notifies the assigned Owner Reviewer; an Owner dispute notifies the assigned Consultant Engineer. Each notice stores the exact transition event ID and current business revision.
3. List/open/read re-resolve the exact project comment, current state, assigned recipient, active account, Design appointment, discipline, role permission, and latest committed transition event. Each history sequence is pinned to its exact event ID in the same transaction; the resolver compares the notice event ID with the event ID at the highest history sequence. Missing historical IDs fail closed, and timestamps or business revisions are not used to establish transition order. A newer response or decision invalidates older notices even if a source version is repeated.
4. The projection contains only a fixed notice code and a same-project comment detail path; no comment text, explanation, drawing file, or evidence bytes are included.
5. The project Design panel renders localized English and Arabic copy for assignment, ready-for-review, and returned states and opens the scoped comment record.

## Limits

No email, reassignment command, automatic comment response, or new authority is introduced.
