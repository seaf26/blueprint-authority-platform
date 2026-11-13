# Contract site handover draft protection

## Purpose

Protect unfinished three-party site handover work from accidental dashboard navigation while preserving the existing immutable handover commands and their retry behavior.

## Acceptance

- Creating a handover marks its dates, designated Owner and Contractor signers, site conditions, constraints, and observations as unsaved work.
- Revising a handover marks all revised facts as unsaved work. Editing the payload after an uncertain command outcome starts a new command identity so an earlier idempotency receipt cannot be replayed for different facts.
- Selecting a private evidence file marks the attachment as unsaved work. Clearing the selection clears only the attachment draft.
- After a confirmed attachment upload, clear both the selected React file and the native file input so its displayed filename does not remain stale. Failed, denied, conflicted, or uncertain uploads preserve the native selection for retry.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared dashboard navigation guard with English and Arabic copy.
- A create, revision, or attachment draft clears only after the matching server result is confirmed. Validation errors, denied requests, conflicts, and uncertain transport outcomes preserve the draft and retry identity.
- Existing authorization, exact evidence scope, handover versioning, three-party sign-off, activation, and signature-policy boundaries do not change.

## Verification plan

`apps/web/scripts/contract-handover-unsaved-navigation.test.mjs` contains deferred source regressions for each draft, server-confirmed cleanup, native attachment-input cleanup and retry preservation, bilingual confirmation, and command-ID behavior. Include it in the final Web script suite, lint/typecheck/build, and authenticated Owner, Contractor, and Resident Engineer EN/AR browser walkthrough. No checks have been run as part of the code-first batch.

## Status

Implementation source is present but unverified. M-05 and W-04 remain open pending bulk verification, independent review, and owner acceptance.

## W-04 command-identity regression follow-up — 2026-11-12

- The handover panel already resets the matching idempotency key when create dates/signers/narrative, revision facts, or the selected attachment changes. The deferred regression now asserts each reset is paired with its own dirty draft update, including attachment clear/reselection.
- This closes a source-coverage gap only; no handover command behavior or server policy changed. The focused Web regression remains unrun for the coordinated verification batch. M-05 and W-04 remain open.
