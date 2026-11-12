# Design concept submission draft protection

## Purpose

Prevent a selected private Architectural concept file from being lost when a user leaves the Design workspace before submitting it.

## Acceptance

- Selecting a file marks the concept submission draft dirty and shows an in-page status in English and Arabic.
- Clearing the file selection clears the draft marker.
- Same-origin dashboard navigation, browser exit, and Back/Forward navigation use the shared dashboard guard.
- The file control and submit action are unavailable while submission is pending.
- Only a confirmed `201` created or `200` replayed submission clears the marker and selected file. Validation, conflict, denied, network, and uncertain outcomes preserve the file selection and dirty marker for review/retry.
- The retry command identity remains stable through uncertain outcomes for the unchanged selected file. Choosing or clearing a file resets the attempt identity; a definitive version conflict also resets it so a refreshed attempt can proceed.
- Existing exact FileVersion binding, authorization, immutable history, review decisions, concept gate, and API contracts remain unchanged.

## Verification

Deferred assertions are added to `apps/web/scripts/design-concept-gate.test.mjs`. Include same-origin navigation cancellation/history, selected and cleared file, confirmed receipt, conflict and uncertain retry, and Consultant/Owner EN/AR journeys in the coordinated Design/Web bulk pass. No checks were run during implementation.
