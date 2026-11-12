# Project creation draft protection

## Purpose

Prevent accidental loss of a new project label and optional regional settings before the draft project is created.

## Acceptance

- Editing project details marks the form as unsaved and displays localized status.
- Browser exit, same-origin dashboard navigation, and history traversal use the shared guard in English and Arabic.
- Fields remain locked during project creation so the submitted payload cannot diverge from the visible form.
- Validation, denied, conflict, and uncertain responses preserve the user's values.
- Only a confirmed `created` or `replayed` project response clears the draft marker.
- Existing draft-only status, access grants, regional defaults, and project creation contract remain unchanged.

## Verification plan

Deferred assertions are in `apps/web/scripts/project-create.test.mjs`. Include them in the final web script suite, lint/typecheck/build, and Owner EN/AR browser walkthrough. No checks were run during the coding batch.

## Status

Implementation is present but unverified. PL-07/W-05 remain open pending bulk verification, independent review, and owner acceptance.
