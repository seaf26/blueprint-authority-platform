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

Deferred assertions cover guard registration, draft status, successful-submit clearing, bilingual confirmation copy, and source recovery. Only a `409` with `error.conflict_reason: stale-selected-source` refreshes current source options and enables reselection. Idempotency, existing-target, Contract/handover, and drawing-series conflicts remain blocked with distinct errors. Selecting a different source after a stale-source conflict resets only source-bound drawing/upload/command identities while retaining the PDF, metadata, and unsaved guard. The API error discriminator and OpenAPI contract are covered by the drawing regression source. Web tests, lint, typecheck, build, API tests, and authenticated Contractor EN/AR walkthrough remain in the coordinated bulk pass. E-07/W-05 remain open.

## Boundaries

No drawing lifecycle or business workflow changes; the submit API now exposes a stable conflict reason so clients can distinguish stale selected sources from conflicts that source reselection cannot resolve. No financial file or award behavior is added.
