# Contract Site team change draft protection

## Purpose

Protect Contractor team-member addition/replacement requests and Consultant review reasons from accidental navigation.

## Acceptance

- Editing the proposal facts or selecting a CV marks the team change draft as unsaved.
- Each Consultant review reason is tracked independently by the exact team change record.
- Only a confirmed `created` proposal receipt or `recorded` review result clears its matching draft. CV upload alone does not clear the proposal draft.
- Proposal and review mutations are serialized so a second action cannot replace the pending action identity. Inputs and decisions remain locked while any team mutation is pending; failures and uncertain results preserve the draft for retry.
- Retrying an identical Consultant decision reuses its command ID; changing the decision facts uses a different ID.
- Selecting a CV starts a fresh proposal attempt even when a newly selected file has the same name, size, and modification time; retrying without changing the selected file reuses the attempt IDs.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared guard with English and Arabic copy.
- Existing current-roster restriction, exact CV version, Consultant authority, and commencement gate remain unchanged.

## Verification plan

Deferred source assertions are in `apps/web/scripts/site-team-workspace.test.mjs`. Include them in the final Web script suite, lint/typecheck/build, and authenticated Contractor/Consultant EN/AR walkthrough. No checks were run during this coding batch.

## Status

Implementation is present but unverified. W-04 remains open pending bulk verification, independent review, and owner acceptance.
