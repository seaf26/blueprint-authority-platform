# Site RFI composition unsaved-work protection

## Goal

Prevent accidental loss of an RFI draft while composing a question against an exact current approved drawing, including while its supporting file is uploaded or the submission result is uncertain.

## Requirements

- Drawing selection, subject, question, and optional supporting-file selection register with the shared dashboard navigation guard.
- Browser exit, same-origin dashboard links, and Back/Forward use the localized English/Arabic confirmation.
- Clear the dirty marker only after a confirmed submission receipt or an explicit user action to start a new RFI and discard the current draft.
- Attachment upload success alone does not clear the draft; retain the exact FileVersion and existing idempotency identities through uncertain outcomes.
- Show localized in-page unsaved status while the draft is dirty.
- Preserve exact drawing version, access checks, RFI lifecycle, and the rule that an answer does not approve work or payment.

## Acceptance

- Deferred regression covers the shared hook, draft marker, explicit reset and confirmed-receipt cleanup, localized messages, and exact drawing-version submission.
- Authenticated EN/AR browser walkthrough covers draft edits, file selection, failed/uncertain upload and submit, reset, success, navigation cancellation, and RTL presentation.
- E-05/W-05 remain open until the complete Site workflow passes bulk verification and independent review.

## Implementation checkpoint — 2026-11-12

The Contractor RFI composer now protects drafts with the shared navigation guard and localized status/confirmation. Reset and confirmed submission clear the draft marker; failed and uncertain results retain existing retry state. Regression source coverage was extended but not executed.
