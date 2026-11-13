# Site Contractor drawing draft protection

## Goal

Prevent accidental loss of a Contractor's drawing number, title, selected Design revision, resubmission target, or securely staged PDF.

## Scope

- Protect the existing Contractor drawing upload and submission flow in `SiteContractorDrawingForm`.
- Preserve exact Design source and parent-review references, upload and submission idempotency keys, CSRF/origin handling, and current Contract authorization.
- Keep existing private evidence behavior and Consultant review lifecycle unchanged.

## Acceptance

1. Selecting a source/review target, editing fields, or selecting a PDF marks the form unsaved and shows localized EN/AR status.
2. Same-origin navigation, browser history, and before-unload are guarded while the draft or uploaded-but-unsubmitted PDF exists.
3. A confirmed submission clears this form's guard; denied, stale, failed, or uncertain responses keep its draft guarded for retry.
4. The form has a separate guard key from concurrent dashboard forms.

## Verification status

Deferred assertions cover guard registration, draft status, successful-submit clearing, bilingual confirmation copy, and recovery after a submission conflict. A conflict refreshes current source options; selecting a different source resets only source-bound staged upload/command identity while retaining the PDF, metadata, and unsaved guard. Web tests, lint, typecheck, build, and authenticated Contractor EN/AR walkthrough remain in the coordinated bulk pass. E-07/W-05 remain open.

## Boundaries

No API or business workflow changes; no financial file or award behavior is added.
