# Site meeting minutes: progressive form sections

## Task identity and status

- **Task:** SITE-MEETING-MINUTES-FORM-UX-01; a W-05 presentation slice within E-05 / BA-E13.
- **Status:** Code complete; unverified. Owner acceptance remains open.
- **Checkout:** `codex/site-grade-d-arabic`, with extensive unrelated working-tree changes. Preserve all unrelated files and `tmp/`.
- **Change boundary:** UI structure and localized helper copy only. Preserve API requests, permissions, identifiers, validation, CSRF, idempotency, and workflow transitions.

## Current implementation and gap

The Site meeting-minutes form renders meeting type, meeting date, attendee account IDs, agenda, decisions, actions, issued FileVersion IDs, and required signature account IDs as one continuous set of inputs. Most can be empty, but they take equal visual space and make the first view dense.

The current API contract requires `decisions`, `actions`, `issuedFileVersionIds`, and `requiredSignatureAccountIds` to be present as arrays, but allows each array to be empty. The core meeting type/date/attendees/agenda are required. The UI can therefore group optional fields in native disclosure sections while continuing to submit the same fields and empty arrays when the sections remain closed.

## Synthetic data and acceptance identities

- **Source regression fixture:** no database is required. `apps/web/scripts/site-meeting-minutes-routes.test.mjs` already covers the localized dictionary and unchanged BFF boundary; the new regression checks the disclosure structure and keeps it unrun for the bulk phase.
- **Authoritative API shape:** `IssueSiteMeetingMinutesController` requires the exact field allowlist. `contracts/openapi/phases/site.yaml` schema `IssueSiteMeetingMinutesCommand` marks all fields required and defines the optional arrays. Empty arrays are valid. `IssueSiteMeetingFollowUpCommand` has the same required arrays.
- **Lifecycle fixture:** `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php` creates synthetic meeting records, action owners, exact evidence, follow-up versions, and grants. Tests use factory users and `Passport::actingAs`; no email/password is needed.
- **Optional browser account:** use the existing local Consultant preview role only if an authorized current meeting record is already available. The account source and private password locations are documented in spec 150; do not read or store password values. The preview Contract is locked, so do not fabricate signatures or bypass activation to seed a browser record.

## Acceptance criteria

1. The always-visible form section contains meeting type, meeting date, attendees, and agenda.
2. Optional decisions/actions are grouped under a keyboard-operable native disclosure element, collapsed initially.
3. Issued FileVersion and required signature-reference fields are grouped under a separate keyboard-operable native disclosure element, collapsed initially. Copy continues to make clear that signature references have no legal-validity effect.
4. Both disclosure summaries, descriptions, and labels come from English and Arabic locale dictionaries. The existing page `lang`, `dir`, and natural-direction/LTR isolation remain intact.
5. Submitting with disclosures closed still sends `decisions: []`, `actions: []`, `issuedFileVersionIds: []`, and `requiredSignatureAccountIds: []`; opening and editing them submits the same fields with their current values. Field names and values are unchanged.
6. Follow-up selection remains available whenever the loaded record permits it. Submit, upload, and completion actions retain their current positions relative to the form and their current permission-controlled behavior.
7. Add an unexecuted source regression that inspects field grouping and verifies the documented request fields remain present. Run it only in the bulk-verification phase.
8. No API, database, contract, permission, identity, seeder, event, signature, payment, notification, or legal-effect changes. W-05/E-05 remain open pending complete verification and Owner acceptance.

## Dependencies and owned files

- Existing UI: `apps/web/src/app/(main)/dashboard/site/site-meeting-minutes.tsx`.
- English/Arabic copy: `apps/web/src/lib/i18n/dashboard-locale.ts`.
- Existing route regression source: `apps/web/scripts/site-meeting-minutes-routes.test.mjs`.
- New source regression: `apps/web/scripts/site-meeting-minutes-form-ux.test.mjs`.
- This task spec and ledger: `specs/151-site-meeting-minutes-progressive-form/{spec,tasks}.md`.
- API and shared request contract are read-only dependencies.

## Deferred verification

- [ ] Run the new form-UX regression and existing meeting-minutes route/bidi regressions together during the bulk pass.
- [ ] Run Web Biome, typecheck, and production build with the completed coding batch.
- [ ] Review the UI diff to confirm the same request object is submitted when either disclosure stays closed or is opened.
- [ ] If a current authorized synthetic record is already available, review both locales and keyboard disclosure behavior. Do not create signatures or unlock the preview Contract.
- [ ] Record exact bulk results; do not mark W-05/E-05 Done without full criteria and Owner acceptance.

## Coding checkpoint — 2026-11-07

- Kept meeting type, date, attendee references, and agenda visible. Grouped optional decisions/actions and optional file/signature references into separate native `<details>` sections, collapsed initially and operable by keyboard.
- Added English/Arabic summaries and helper descriptions. Signature-reference copy explicitly retains the existing no-legal-effect boundary.
- The command still builds and submits all four API-required arrays, including empty arrays when disclosure sections are closed. Follow-up selection, locale/bidi handling, request paths, headers, fields, and server permissions remain unchanged.
- Added `site-meeting-minutes-form-ux.test.mjs` and updated the existing route dictionary source regression. No tests or checks were executed.
