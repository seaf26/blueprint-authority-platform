# Tender publication draft protection

## Purpose

Protect an Owner's in-progress Tender package configuration from accidental navigation before package publication is confirmed.

## Acceptance

- Any package field change marks the draft as unsaved and shows localized status.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared guard in English and Arabic.
- All package controls are disabled while publication is pending so the payload cannot diverge from the visible settings.
- Validation, blocked, denied, conflict, and uncertain outcomes preserve the user's settings and retry identity where applicable.
- Only a confirmed `published` receipt clears the draft marker.
- Package immutability, exact FileVersion pins, publication authorization, and audit/outbox behavior remain unchanged.

## Verification plan

Deferred source assertions are in `apps/web/scripts/tender-publication-localization.test.mjs`. Include them in the final web script suite, lint/typecheck/build, and Owner EN/AR Tender publication walkthrough. No checks were run during the coding batch.

## Status

Implementation is present but unverified. T-01/W-05 remain open pending bulk verification, independent review, and owner acceptance.
