# Design drawing registration and evidence unsaved-work protection

## Goal

Protect the active drawing registration and revision evidence-upload forms from accidental navigation while preserving current API payloads, authorization, and idempotency.

## Requirements

- Any edited drawing-registration field marks the form dirty. A successful created/replayed receipt resets the form and clears the dirty key. Errors retain the input and retry identity.
- Selecting a revision evidence file marks that revision's upload dirty. A confirmed attached receipt clears the marker and resets the file input.
- A successful file storage operation that has not attached the exact FileVersion remains dirty. The interface keeps the existing attach retry and command identity. Definite failures do not discard the selected file.
- Each form uses the shared dashboard guard for browser exit, same-origin navigation, and Back/Forward, and displays a localized EN/AR unsaved status.
- No API, authorization, file access, drawing lifecycle, or evidence semantics change.

## Acceptance

- Regression source checks the shared guard, dirty/clear transitions, in-page status, and bilingual text.
- Deferred bulk browser pass verifies registration edits, successful creation, registration failure retry, selected-file exit, upload-with-attachment-pending exit, attachment retry, and successful cleanup in English and Arabic.
- D-01/W-05 remain open until full workflow verification and independent review pass.

## Implementation checkpoint — 2026-11-12

The drawing registration and revision evidence upload forms are registered with the shared hook and localized. Regression sources were extended but not executed. Include in the deferred Design/Web checks and bilingual walkthrough.
