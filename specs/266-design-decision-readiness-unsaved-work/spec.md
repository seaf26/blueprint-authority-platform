# Design decision and readiness unsaved-work protection

## Goal

Protect the Owner's revision rejection reason and the Consultant's discipline reopening reason from accidental navigation or closing their dialog. Preserve decision authority, exact revision versions, freeze/unfreeze requests, and idempotency.

## Requirements

- A non-empty rejection reason marks the exact revision's decision form dirty; clearing it removes the marker. Confirmed decision response clears it. Disable the reason field while the command is pending.
- A non-empty unfreeze reason marks the project readiness action dirty. Confirmed unfreeze clears it; closing or cancelling the modal prompts before discarding text.
- Both workflows use the shared dashboard navigation guard and localized English/Arabic status and leave prompts.
- No request contract, authorization, version, readiness, or lifecycle behavior changes.

## Acceptance

- Deferred bulk browser checks cover typed reason, cleared reason, navigation cancel/confirm, modal close/cancel, success, and error retention in both locales.
- No task is Done until full Design acceptance and independent review pass.

## Implementation checkpoint — 2026-11-12

Decision rejection and readiness reopening reasons are guarded. Source regression assertions were added but not executed. Include in the deferred Design/Web bulk pass. D-01/W-05 remain open.
