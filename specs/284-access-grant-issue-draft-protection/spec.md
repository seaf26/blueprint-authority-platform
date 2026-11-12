# Access grant issuance draft protection

## Purpose

Prevent accidental loss of an Owner administrator's exact delegated grant request before the scoped access grant is confirmed.

## Acceptance

- Changes to target, role, scope, permission IDs, effective dates, context, restrictions, or reason mark the grant request as unsaved and show localized status.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared guard in English and Arabic.
- Form fields lock while the grant command is pending or its outcome is uncertain, preventing the visible request from diverging from the submitted payload.
- Validation, denial, conflict, and uncertain outcomes preserve the request draft; an uncertain result remains fail-closed.
- Only an `issued` response with the grant ID and record version clears the draft marker.
- Server-side delegation, target lookup, authorization, idempotency, and grant lifecycle remain authoritative and unchanged.

## Verification plan

Deferred source assertions are in `apps/web/scripts/access-grant-management.test.mjs`. Include them in the final Web script suite and Owner EN/AR walkthrough for validation, denied, conflict, uncertain, and confirmed issuance states. No checks were run during the coding batch.

## Status

Implementation is present but unverified. PL-02/W-05 remain open pending bulk verification, independent review, and owner acceptance.
