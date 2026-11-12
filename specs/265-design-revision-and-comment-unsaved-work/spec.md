# Design revision and comment unsaved-work protection

## Goal

Protect revision reservation, raising a review comment, and responding to or disputing an existing Design comment from accidental navigation. Preserve exact revision targeting, current access checks, request payloads, command retry identity, and immutable history.

## Requirements

- Revision reservation tracks edits and clears its dirty marker only after a created/replayed reservation receipt.
- Raising a revision comment tracks classification/text edits. It clears only after a validated server receipt. Closing the inline composer prompts before discarding entered data.
- Existing comment response/dispute forms track their own per-comment action drafts. A confirmed submitted response clears only that action's draft; failures preserve the fields and retry command identity.
- All forms use the shared dashboard guard for browser exit, same-origin navigation, and Back/Forward, and show localized EN/AR status.
- No API, authority, state transition, version check, or evidence-selection behavior changes.

## Acceptance

- Source regression asserts guard registration, dirty/clear transitions, and bilingual copy.
- Deferred bulk browser pass covers edits/reverts, composer close confirmation, navigation cancellation, success, denied/conflict/network error preservation, and locale direction.
- D-01/W-05 remain open until full Design workflow verification and independent review.

## Implementation checkpoint — 2026-11-12

The three forms use per-form dirty keys and the shared navigation guard. Regression sources were extended but not executed. Include all paths in the deferred Design/Web checks and authenticated EN/AR walkthrough.
