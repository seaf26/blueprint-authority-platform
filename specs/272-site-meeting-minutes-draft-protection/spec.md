# Site meeting minutes draft and action protection

## Goal

Protect meeting-minutes issue/follow-up drafts and action evidence/completion work from accidental navigation, while preserving immutable records and safe retry identity.

## Requirements

- Minutes and follow-up form edits register with the shared dashboard navigation guard, display localized in-page status, and warn on browser exit, same-origin navigation, and Back/Forward.
- A minutes/follow-up submission keeps the same command ID and record ID through uncertain responses; fields lock after the first attempt to prevent changing a payload under a reused idempotency key.
- Clear the minutes draft only after the server confirms issuance.
- Each action evidence file has a distinct dirty key. Upload success retains that key until action completion is confirmed; upload alone does not complete the action.
- Keep an upload command ID stable when the outcome is uncertain; after a confirmed upload, clear that upload key so additional exact evidence can be added as a new upload.
- Network failures return the action controls to an idle retryable state without clearing the relevant draft.
- Preserve scoped access, exact FileVersion handling, action ownership, immutable history, and the existing statement that signature references do not establish legal validity.

## Acceptance

- Deferred regression covers guard registration, localized copy, stable command/record retry IDs, action-specific dirty keys, receipt cleanup, and network error recovery.
- Authenticated EN/AR walkthrough covers new minutes, follow-up, issue retry, action evidence upload, completion retry, simultaneous drafts, navigation cancellation, and RTL.
- E-05/W-05 remain open until the full Site meeting workflow passes bulk verification and independent review.

## Implementation checkpoint — 2026-11-12

The meeting-minutes composer and action evidence/completion flows now use shared navigation protection. Issue command and record IDs survive uncertain outcomes; action upload retries retain their ID, while confirmed uploads allow another distinct file. Confirmed completion clears only that action's dirty key. Network failures no longer leave the action controls busy. Regression assertions were added but not run.
