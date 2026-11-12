# Site Grade A–D assessment draft protection

## Goal

Prevent accidental loss of an unrecorded Site inspection grade, accepted quantity, reason, or selected evidence photos.

## Scope

- Protect the existing inspection grade form using the shared dashboard navigation guard.
- Preserve grade validation, quantity limits, photo upload behavior, idempotency, authorization, and immutable grade recording.
- Keep English and Arabic copy localized and the form's existing language and direction behavior.

## Acceptance

1. Changing the grade, quantity, reason, or selected photos marks the form unsaved; returning all values to the initial Grade C/no-input/no-photo state clears its marker.
   The selected-photo input has an accessible, localized action that removes the selection, clears the native input, and restores the no-photo baseline when the other inputs are at their initial values.
2. Same-origin navigation, browser history, and before-unload are guarded while a changed assessment is unrecorded.
3. A confirmed `committed` response clears the marker. Denied, stale, failed, or uncertain outcomes preserve it for review and retry.
4. The form displays a localized unsaved status and uses a localized leave confirmation in English and Arabic.
5. The guard uses a distinct key so another form on the page retains its own unsaved state.

## Verification status

Deferred regression assertions cover tracked inputs, bilingual copy, and clearing after the committed response. Do not run the source test, lint, typecheck, build, or browser walkthrough during the coding batch. Include invalid/denied/stale/uncertain outcomes, photo retry, confirmed receipt, navigation cancellation/history, and Site Engineer EN/AR journeys in the coordinated bulk pass. E-02/W-05 remain open.

## Boundaries

No API, grade, payment, quantity, or photo authorization behavior changes.
