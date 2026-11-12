# Design revision decision controls localization

## Status

Code added; verification is deferred to the bulk phase.

## Scope and current implementation

The revision history page sets the page locale and direction, but its client-side sign-off and CEO approve/reject controls still contain English-only prompts, buttons, helper text, and error/success messages. Its browser metadata is also hardcoded in English. This slice moves all user-facing decision-control copy into the existing English and Arabic dashboard dictionaries, passes the selected locale copy from the server page, and localizes the page title/description.

Keep the current API routes, payloads, command IDs, CSRF handling, decision permissions, rejection-reason requirement, revision-state behavior, and separation of duties unchanged. This task only changes localized presentation and mixed-direction handling for user-entered reason text.

## Sources of truth

- Approved Design decision contract and specs/050-design-technical-signoff/brief.md for technical sign-off behavior.
- specs/005-design-contracts/spec.md and the existing API decision routes/services for CEO approval/rejection and separation of duties.
- Existing English/Arabic dashboardMessages dictionary and the current revision-history page.

## Synthetic data and acceptance identities

- Decision lifecycle data comes from apps/api/tests/Feature/Design/DesignTransmittalTest.php and the existing Design revision test fixtures; no new API or seeded business records are required.
- Preview role mapping is in apps/web/src/server/auth/preview-login.mjs. preview.design-owner-reviewer@example.test is the existing local reviewer identity; its private password is configured through DESIGN_PREVIEW_PASSWORD or the seeder's existing SITE_PREVIEW_PASSWORD fallback.
- LocalDesignRevisionPreviewSeeder.php provisions a reviewer workspace-read grant, not the design.signoff.record authority. No distinct preview owner-ceo identity is currently exposed by the preview role map. Do not widen grants or create credentials for this localization task. Authenticated decision-action walkthroughs require already-authorized synthetic Owner Reviewer/CEO accounts; otherwise defer that browser criterion and record the missing role grant/identity.
- Never include actual password values in repository files, Notion, logs, fixtures, or this spec.

## Acceptance criteria

1. Every prompt, confirmation, action label, rejection-reason label/placeholder, helper/status message, and decision-state label in DecisionControls is sourced from the English/Arabic dictionary.
2. English and Arabic copy preserves the existing sign-off, CEO decision, required-reason, conflict, denied, authentication, invalid-request, retry, and network-error outcomes.
3. Arabic page direction remains RTL; revision IDs and decision technical identifiers remain LTR/readable; user-entered rejection text uses automatic direction.
4. Revision-history page title and description use the selected English/Arabic locale.
5. Keyboard activation, accessible labels/status announcements, and current disabled/pending behavior are preserved.
6. API request paths, payloads, idempotency behavior, role/permission checks, and decision workflow are unchanged.

## Dependencies and expected files

- Depends on the existing revision-history page, decision-controls component, and shared dashboard locale dictionaries.
- Expected changes: decision-controls.tsx, the revision history page.tsx, apps/web/src/lib/i18n/dashboard-locale.ts, a focused source regression under apps/web/scripts/, and this spec/task checklist.

## Deferred bulk verification

- Run the focused localization/source regression and related Design web adapter checks.
- Run Web lint, typecheck, and production build in the bulk phase.
- Walk reviewer sign-off and CEO approve/reject UI in English and Arabic only with existing authorized synthetic identities. Confirm inaccessible accounts remain server-denied.
- Do not mark W-03/D-05 Done from this presentation slice; retain full task acceptance and Owner review.

## Coding checkpoint — 2026-11-07

- DecisionControls now receives all copy from the current page locale. The action prompts, buttons, required rejection reason, status/error messages, and terminal decision labels are localized in English and Arabic.
- The current API route, command payload, retry key, CSRF behavior, server authorization, and separation-of-duties rules are unchanged. Rejection text uses automatic bidi direction.
- The revision-history metadata title/description now use the same selected locale as page content.
- Added a focused source regression at apps/web/scripts/design-revision-decision-localization.test.mjs. It has not been run.

## UX continuation — 2026-11-10

- Sign-off and CEO approve/reject confirmations use the shared in-app dialog with localized title, description, actions, and RTL direction. The reject reason is validated before opening the confirmation.
- Existing command payloads, CSRF token, idempotency key, authority checks, retry behavior, and separation-of-duties rules are unchanged. Source regression added to `apps/web/scripts/design-freeze-action.test.mjs`; execution remains deferred to the coordinated bulk pass.
