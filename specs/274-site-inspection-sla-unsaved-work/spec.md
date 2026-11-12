# Contract Site inspection response-time draft protection

## Purpose

Prevent accidental loss while an Owner configures response times and classifies draft Contract work items.

## Acceptance

- Editing standard/complex response hours or any work-item classification marks the complete configuration draft as unsaved.
- Browser exit, same-origin dashboard navigation, and browser history traversal use the shared dashboard navigation guard with English and Arabic copy.
- Fields lock while the configuration command is pending. Only a confirmed `configured` server result clears the draft marker.
- Validation errors, denials, version conflicts, and uncertain transport results retain the draft and command ID. Editing after an uncertain result resets the command ID for the changed payload.
- No response-time default, penalty formula, or operational schedule is inferred. Existing Contract scope and authorization remain authoritative.

## Verification plan

`apps/web/scripts/site-inspection-sla-unsaved-navigation.test.mjs` adds deferred source regressions. Include the source in the final Web script suite, lint/typecheck/build, and authenticated Owner EN/AR browser walkthrough. No checks have been run in the code-first batch.

## Status

Implementation is present but unverified. E-01/W-04 remain open pending bulk verification, independent review, and owner acceptance.
