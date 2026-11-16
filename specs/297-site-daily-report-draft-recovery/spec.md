# Site daily progress report draft recovery

**Status:** Implemented locally on `dev`; open for the coordinated bulk verification and independent review.

## Goal

Let a Contractor Site Engineer recover an incomplete Site daily progress report after leaving the form, without widening issued-report history or exposing draft content to another actor.

## Authorization contract

- Draft list, detail, and photo access require the currently active author CustomerAccount and its current company to match both the report author and the awarded Contractor company.
- The exact Contract must remain Active and Site Available. The draft's stored Contract business version must equal the current Contract business version.
- The current exact-Contract grant must allow `site.daily-report.submit` for `contractor-site-engineer` in Execution on draft state.
- Owner, Consultant, and all other Contractor access to draft list/detail/photo requests returns the same concealed not-found outcome, even when an Owner or Consultant read grant includes draft state. Their existing issued-report reads remain unchanged.
- Draft photos are previewed with the shared `SiteEvidencePreview` component and reused by FileVersion ID through the existing protected private photo stream. The component fetches same-origin, checks private response headers and detected format, and bounds the response size. No public or alternate file route is added.
- Recovery has no automatic notification, outbox, issue, or financial effect. Existing submit behavior remains the only way to issue a report.

## Deferred regression coverage

- API feature source covers current-author list/detail, exact draft content and photo pins, a protected photo request, Owner read grant with draft state, non-author and other Contractor denial, a disallowed Contractor role, stale Contract-version denial, and positive Owner/appointed Consultant reads of an issued report.
- Web source regression covers the private no-store list BFF, EN/AR restore flow, saved field and FileVersion ID restoration, protected photo preview URL, confirmation before replacing a saved draft photograph, and visible loading/empty/unavailable states with retry.
- Current Active/Available scope and the current role/grant are required at request time; no identity, company, permission, or file authority is accepted from the browser.

## Verification state

`git diff --check` passed. No tests, lint, typecheck, build, database, contract validator, or browser checks were run for this coding batch, as requested. Keep this task open until the deferred API/Web regressions and coordinated bulk review pass.
