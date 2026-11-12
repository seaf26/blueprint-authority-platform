# Site inspection detail status localization

## Task identity

- **ID:** SITE-INSPECTION-DETAIL-STATUS-I18N-01; contributes to W-05 and does not close W-05 or E-01/E-02/E-03.
- **Status:** In progress; implementation is not verified or owner accepted.
- **Purpose:** Localize the Site inspection state shown on the inspection detail, linked correction follow-up, and Grade C/D dispute context.
- **Boundary:** Presentation only. Preserve the existing Site scoped reads, API values, action visibility, file previews, links, and workflow behavior.
- **Checkout:** `codex/site-grade-d-arabic`, shared worktree with extensive changes. Preserve unrelated work and `tmp/`.
- **Verification policy:** Add focused regression source but do not run tests, lint, typecheck, build, browser walkthrough, diff checks, or validators during this coding phase; defer them to the bulk pass.

## Current behavior and gap

The Site inspection detail page sets EN/AR `lang` and direction and already defines `dashboardMessages[locale].siteInspection.states` for `submitted`, `claimed`, `accepted`, `correction-required`, and `rejected`. The page currently renders raw API state strings in three user-visible locations: the inspection summary heading, the linked correction follow-up, and the restricted Grade C/D dispute context. Arabic users therefore see English state identifiers in these locations.

## Exact acceptance criteria

1. Known inspection states in all three locations are displayed using the existing locale dictionary for English and Arabic. The original API enum is not modified or sent back.
2. Unknown values remain readable in their original form and are isolated with `bdi dir="auto"`.
3. User-authored activity, location, discipline, decision reason, and instructions remain unchanged. Existing locale handling, authorization-derived forms, preview routes, and workflow links remain unchanged.
4. Add an unrun source regression that covers all three display locations, the shared dictionary lookup, and the unknown-state fallback.
5. No API, database, authorization, seed, login, environment, or workflow behavior changes are made. W-05 and Site parent tasks remain open pending the bulk pass and owner acceptance.

## Synthetic data and local acceptance identity

- **API source:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` contains synthetic inspection decisions and state transitions for submitted, claimed, accepted, correction-required, and rejected records.
- **Browser identity:** `preview.contractor@example.test` is provisioned by `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php` and is listed in `apps/web/src/server/auth/preview-login.mjs`. The password is held in ignored local environment configuration (`SITE_PREVIEW_PASSWORD` / configured local preview login secret); do not read, print, record, or commit its value.
- **Browser data limitation:** the local Site preview Contract remains locked without completed handover signatures. Do not bypass the release gate or create fabricated signatures. A browser walkthrough requires an authorized synthetic active Contract fixture.

## Dependencies and owned files

- Existing English/Arabic state dictionary: `apps/web/src/lib/i18n/dashboard-locale.ts` (read-only).
- Site detail Server Component: `apps/web/src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx`.
- Focused regression source: `apps/web/scripts/site-inspection-detail-status-localization.test.mjs`.
- This spec/checklist and `specs/008-site-contracts/verification.md` checkpoint.

## Deferred bulk verification

- [ ] Run the new regression with the deferred Site/Web suite.
- [ ] Run applicable Web lint, typecheck, and production build in the bulk pass.
- [ ] Walk authorized inspection detail, follow-up, and dispute-context states in English and Arabic when valid synthetic active Site data is available.
- [ ] Confirm all action controls, file previews, scope links, loading/denied states, and unknown-state fallback remain correct.

Keep W-05 and E-01/E-02/E-03 open until their full criteria, verification, and owner acceptance pass.
