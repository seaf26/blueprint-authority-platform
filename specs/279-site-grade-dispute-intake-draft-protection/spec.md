# Site Grade C/D dispute draft protection

## Purpose

Prevent accidental loss of the Contractor's reason and selected exact inspection-evidence versions before the dispute receipt is confirmed.

## Acceptance

- Editing the reason or changing selected evidence marks the dispute intake as unsaved and presents the existing localized status copy.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared guard in English and Arabic.
- Failed or uncertain submission keeps the draft protected and preserves the same idempotency key/payload when retrying unchanged facts.
- Only a confirmed `submitted` receipt clears the dispute intake draft marker.
- Existing Grade C/D eligibility, exact evidence selection, immutable target/decision references, audit receipt, and adjudication/release boundaries remain unchanged.

## Verification plan

Deferred source assertions are in `apps/web/scripts/site-grade-dispute.test.mjs`. Include them in the final Web script suite and Contractor EN/AR walkthrough with stale, denied, and pending-receipt states. No checks were run during the coding batch.

## Status

Implementation is present but unverified. E-06/W-05 remain open pending bulk verification, independent review, and owner acceptance.
