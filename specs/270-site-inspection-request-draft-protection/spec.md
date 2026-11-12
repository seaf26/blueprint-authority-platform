# Site inspection request draft protection and retry recovery

## Goal

Protect Contractor inspection-request details, linked NCR/RFI references, proposed coordination dates, and evidence selection against accidental navigation and recover cleanly from uncertain network outcomes.

## Requirements

- Any change in the inspection request form registers with the shared dashboard navigation guard and displays localized EN/AR unsaved status.
- Browser exit, same-origin dashboard navigation, and Back/Forward use the shared localized confirmation.
- Upload success alone does not clear the draft. Retain the exact uploaded FileVersion and the same request/upload/command identifiers for retry.
- Clear the dirty marker only after the submission endpoint confirms the request.
- Rejected upload/submission requests return the form to an idle retryable state, show localized interruption status, and retain the draft and idempotency identity.
- A required linked RFI answer is validated before setting the busy state.
- Keep inputs locked once a request has been staged or while a request is pending.
- Preserve exact work item/drawing/RFI/NCR versions, optional proposed date semantics, role checks, and all payment boundaries.

## Acceptance

- Deferred regression covers guard registration, receipt-bound cleanup, upload and request retry identity, network recovery, pre-busy linked-answer validation, and both locales.
- Authenticated Contractor EN/AR walkthrough covers draft edits, file selection, successful upload followed by retry, denied/conflicted/network outcomes, successful submission, and navigation cancellation in RTL.
- E-01/W-05 remain open until the complete Site lifecycle and bilingual acceptance pass bulk verification and independent review.

## Implementation checkpoint — 2026-11-12

The form now uses the shared navigation guard, preserves its existing request and upload IDs through uncertain outcomes, and handles rejected network calls without remaining busy. Required RFI answer validation occurs before entering the busy state. Regression source coverage was extended but not executed.
