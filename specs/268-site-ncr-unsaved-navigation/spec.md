# Site NCR unsaved-work navigation protection

## Goal

Prevent accidental loss of manual NCR creation, Contractor response, Consultant review, and authorized deadline-change drafts in the Site dashboard. Preserve current role checks, command receipts, exact evidence versions, NCR state transitions, and the rule that an NCR decision alone does not change payment eligibility.

## Requirements

- The manual NCR form registers edits and selected observation evidence with the shared dashboard navigation guard.
- Each open NCR response, review, and deadline-change form has an independent dirty key so one successful command does not clear another record's draft.
- Browser exit, same-origin dashboard navigation, and Back/Forward navigation use the shared confirmation behavior and localized English/Arabic copy.
- A confirmed server result clears only the matching draft. Upload errors, permission denials, conflicts, and uncertain responses retain the draft marker and existing retry behavior.
- Inputs are disabled while a mutation is pending so a completed response cannot discard edits entered during the request.
- The page shows a localized unsaved-work status while any NCR form is dirty.
- No API, authorization, deadline, severity, evidence, closure, penalty, or payment behavior changes.

## Acceptance

- Deferred source regression covers the shared guard, distinct per-form keys, receipt-bound cleanup, pending input lock, status copy, and both locales.
- Authenticated bilingual browser walkthrough covers multiple simultaneous NCR drafts, cancellation, confirmed navigation, failed/conflicted commands, file selection, and successful cleanup.
- E-04/W-05 remain open until the complete Site workflow is bulk-verified and independently reviewed.

## Implementation checkpoint — 2026-11-12

The Site NCR workspace now guards manual creation and per-NCR response, review, and deadline drafts. English/Arabic copy and source regression assertions were added. No checks or browser walkthroughs were run; include this slice in the coordinated Site/Web bulk pass.
