# Access grant maintenance draft protection

## Purpose

Prevent accidental loss of an Owner administrator's in-progress exact grant narrowing or revocation request.

## Acceptance

- Editing action, grant ID/version, permissions, effective period, or reason marks the maintenance request as unsaved in English and Arabic.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared navigation guard.
- Form controls lock during submission, grant-list refresh, or an uncertain outcome so the submitted target/version and request facts stay stable.
- Grant selection and list continuation remain locked while the mutation outcome is uncertain; do not start another grant mutation until the page is refreshed and current record state is rechecked.
- Selecting a different grant while the maintenance form has unsaved edits requires explicit confirmation; cancellation preserves the current draft.
- Denial, conflict, validation, and uncertain results preserve the draft. Only a confirmed `narrowed`/`revoked` response with a record version clears it.
- Current delegation checks, separation, server authorization, and grant lifecycle are unchanged.

## Verification plan

Deferred assertions are in `apps/web/scripts/access-grant-management.test.mjs`. Include them in the final web script suite and Owner EN/AR walkthrough for narrow, revoke, validation, conflict/refresh, uncertain, and confirmed outcomes. No checks were run during the coding batch.

## Status

The 401/403/404 denial path now preserves the selected target, expected record version, and dirty form draft while clearing the managed-grants list and cursor and showing the denied state. Deferred source assertions cover those guarantees. No test suite was run; PL-02/W-05 remain open pending bulk verification, independent review, and owner acceptance.
