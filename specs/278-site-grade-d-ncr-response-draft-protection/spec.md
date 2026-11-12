# Grade D Contractor response draft protection

## Purpose

Protect the Contractor's Grade D NCR response text, completion time, and selected correction photo, plus the Consultant's reason/instructions and decision mode, from accidental navigation before a response or decision is confirmed.

## Acceptance

- Editing any response fact or selecting a correction photo marks this form as unsaved and displays localized status.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared unsaved-navigation guard in English and Arabic.
- Failed or uncertain uploads/responses keep the draft protected for retry.
- Only a confirmed saved response clears this form's draft marker.
- Consultant review reason, further instructions, and close-versus-keep-open selection are protected independently; only a confirmed decision clears that review draft.
- Existing response identity, evidence version pinning, server-clock validation, Consultant review, and NCR lifecycle remain unchanged.

## Verification plan

Deferred assertions are in `apps/web/scripts/site-grade-d-ncr-localization.test.mjs`. Include them in the final Web script suite, lint/typecheck/build, and authenticated Contractor EN/AR Grade D journey. No checks were run during the coding batch.

## Status

Implementation is present but unverified. E-03/W-05 remain open pending bulk verification, independent review, and owner acceptance.
