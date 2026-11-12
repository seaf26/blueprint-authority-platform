# Design transmittal receipt assignment draft protection

## Purpose

Protect Owner Document Controller reviewer selections before a Design transmittal receipt is recorded.

## Acceptance

- Reviewer selections are tracked independently for each issued transmittal.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared navigation guard with English and Arabic copy.
- Only a confirmed `received` result clears the exact transmittal's draft. Validation, access, conflict, and transport errors preserve the selection and retry state.
- Changing reviewer selection resets the command ID because the submitted reviewer set changed; retrying the same selection after an ambiguous result reuses the same ID.
- Existing transmittal source version, eligible reviewer list, Owner document-control authority, server receipt time, and review-SLA behavior remain unchanged.

## Verification plan

Deferred source assertions are in `apps/web/scripts/design-transmittal-localization.test.mjs`. Include them in the final Design/Web script suite, lint/typecheck/build, and authenticated Owner Document Controller EN/AR walkthrough. No checks were run during this coding batch.

## Status

Implementation is present but unverified. D-03/W-02 remain open pending bulk verification, independent review, and owner acceptance.
