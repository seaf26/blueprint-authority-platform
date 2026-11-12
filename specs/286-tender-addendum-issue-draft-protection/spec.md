# Tender addendum issue draft protection

## Purpose

Protect the Owner's selected scope-change clarification, replacement FileVersions, and predecessor addendum while preparing a shared Tender addendum.

## Acceptance

- Changes to clarification, exact replacement files, or predecessor mark the draft unsaved with EN/AR status.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared guard.
- Inputs lock during publication; only the existing accepted `200`/`202` issue response clears the draft before refresh.
- An identical retry after a network-uncertain result reuses its idempotency key. Any changed payload facts receive a new key; exact package and response versions remain pinned in the request.
- Validation, denial, conflict, and uncertain outcomes preserve draft state. Existing addendum publication, acknowledgements, and bidder visibility behavior remain unchanged.
- No real email is sent; shared-scope responses remain pending until the Owner issues the addendum.

## Verification plan

Deferred source assertions are in `apps/web/scripts/tender-addendum-ui.test.mjs`. Include them in the final Web script suite and Owner EN/AR walkthrough for changed scope, selected versions, supersession, retry, confirmed issue, and navigation cancellation/history. No checks were run during the coding batch.

## Status

Implementation is present but unverified. T-03/W-05 remain open pending bulk verification, independent review, and owner acceptance.
