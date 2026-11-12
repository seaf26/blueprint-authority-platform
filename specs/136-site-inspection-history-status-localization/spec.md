# Site inspection history status localization

## Task identity

- **ID:** SITE-INSPECTION-HISTORY-STATUS-I18N-01; contributes to W-05 and does not close W-05 or E-01/E-02/E-03.
- **Status:** In progress; implementation is not verified or owner accepted.
- **Purpose:** Render Contractor inspection-history workflow states using the existing English/Arabic Site status dictionary.
- **Boundary:** Presentation only. Preserve the Site history read route, authorization, data projection, record links, and workflow state values.
- **Checkout:** `codex/site-grade-d-arabic`, shared worktree with extensive existing changes. Preserve all unrelated edits and `tmp/`.
- **Verification policy:** Add source regression coverage, but do not run tests, lint, typecheck, build, browser walkthrough, diff checks, or validators during this coding phase. Defer them to the agreed bulk verification pass.

## Current behavior and gap

`site-inspection-history.tsx` reads the current Contractor account's scoped requests and already localizes the surrounding card, access/empty/loading/error copy, dates, and inspection numbers. It renders `item.state` directly, however, so enum values such as `correction-required` remain English in Arabic. The existing `dashboardMessages[locale].siteInspection.states` dictionary already contains translations for `submitted`, `claimed`, `accepted`, `correction-required`, and `rejected`.

## Exact acceptance criteria

1. Known Site inspection states are displayed through the existing locale dictionary in both English and Arabic; the API enum values and request/read contracts remain unchanged.
2. Unknown state values remain legible in their original form and use automatic bidirectional isolation so they do not corrupt Arabic text layout.
3. Contractor-authored activity/location/discipline content remains unmodified and follows automatic text direction. Existing locale date and number formatting, access states, record links, and visible record scope remain unchanged.
4. Add a source regression that checks mapping through the existing dictionary and the unknown-state fallback. Add it but do not execute it in this phase.
5. No API, database, authorization, seed, login, workflow, or environment changes are made. No task status is advanced. W-05 remains open pending the full authenticated bilingual walkthrough and owner acceptance.

## Synthetic data and local acceptance identity

- **API synthetic source:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` builds synthetic Site inspection requests and state transitions; use it later for data shape, not as persistent browser data.
- **Browser identity source:** `preview.contractor@example.test` is the synthetic Contractor identity in `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php` and `apps/web/src/server/auth/preview-login.mjs`. Its password is held only in ignored local environment configuration (`SITE_PREVIEW_PASSWORD` / the configured local preview login secret); do not read, print, write, or commit its value.
- **Browser data limitation:** the local Site preview Contract is intentionally locked without completed handover signatures. Do not bypass that gate or fabricate a released Contract for this presentation-only task. Browser walkthrough remains deferred until an authorized synthetic active Contract fixture exists.

## Dependencies and owned files

- Existing locale resolver and status map: `apps/web/src/lib/i18n/dashboard-locale.ts` (read-only dependency).
- Site history UI: `apps/web/src/app/(main)/dashboard/site/site-inspection-history.tsx`.
- Regression source: `apps/web/scripts/site-inspection-history-status-localization.test.mjs`.
- This spec/checklist and checkpoint: `specs/136-site-inspection-history-status-localization/` and `specs/008-site-contracts/verification.md`.

## Deferred bulk verification

- [ ] Run the new focused regression with the other deferred Site/Web tests.
- [ ] Run applicable web lint, typecheck and production build in the bulk pass.
- [ ] Walk Contractor inspection history in English and Arabic using authorized synthetic Site data, including each supported status and empty/loading/denied/unavailable states.
- [ ] Confirm record links and payloads remain unchanged and unknown states remain readable.

Keep W-05 and all parent Site tasks open until their full criteria, bulk verification, and owner acceptance pass.
