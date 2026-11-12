# Site Contractor access to issued daily-report history

## Status and sources

- **Parent:** E-05 / BA-E12, daily progress reports. This is a bounded implementation slice, not E-05 completion.
- **Contract authority:** `specs/070-site-daily-progress-reports/spec.md` requires current company-scoped reads and denial for another Contractor; `contracts/openapi/phases/site.yaml` defines the existing report list and exact report detail routes.
- **Current evidence:** `ListScopedDailyProgressReports` and `ReadScopedDailyProgressReport` currently admit Owner and appointed Execution Consultant readers only. `site-period-report.tsx` already consumes those routes and renders report content; `DownloadDailyProgressReportPhoto` delegates to the same detail authorization before streaming.
- **Current revision:** local worktree on `codex/site-grade-d-arabic`; preserve all unrelated changes.

## Goal

Allow the currently awarded Contractor company to read its own issued daily-report history and exact report/photo evidence through the existing Site UI. Keep all reads within the active Contract and current `site.daily-report.read` grant. Do not expose drafts or reports authored by another company.

## Data and acceptance identity

- **API regression data:** extend the existing synthetic daily-report flow in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`: the established Site fixture creates an Active/Available Contract, current handover and Contractor account; `dailyReportPayload()` issues one report. Add an exact current-contract Contractor read grant for the existing Contractor Site Manager identity, then exercise report list, report detail and its exact pinned photo. Add a distinct synthetic rival Contractor account/grant for concealed denial where the fixture supports it.
- **Browser identity:** `Database\Seeders\LocalSiteAcceptancePreviewSeeder` provides `preview.contractor@example.test` as the synthetic Contractor Site Manager. The private local password is supplied through `SITE_PREVIEW_PASSWORD`; use the configured local value and never copy it into this spec or Notion. The seeder’s deterministic Project/Contract and grant IDs are declared in `LocalSiteTeamPreviewContractSeeder` and `LocalSiteAcceptancePreviewSeeder`.
- **Browser record and current limitation:** the API fixture creates the issued report. The local preview Contract is intentionally locked until the approved handover workflow exists; do not unlock it or seed around that gate. Therefore authenticated browser acceptance cannot use that preview Contract yet. The local preview identity and exact grant are documented for use when a valid Active/Available synthetic Contract exists.
- **Database boundary:** synthetic local MySQL only. Do not run the seeder during this coding batch. No real account, credential, project, or report data is used.

## Authorization and behavior

1. Existing Owner reads remain current contract-scoped `site.daily-report.read` reads with no appointment requirement.
2. Existing Consultant reads remain current `site.daily-report.read` reads plus a current Execution appointment.
3. A Contractor reader must be in `contract.awardedCompanyId`, hold a current exact-Contract `site.daily-report.read` grant, and request a report whose `author_company_id` equals that awarded company. Contractor access does not require an Execution appointment.
4. The Contractor list contains only `issued` reports for the current Contract business version and awarded-company author. Drafts, stale Contract versions, malformed rows, foreign-company records, and guessed IDs remain concealed.
5. Detail reads bind report ID, project ID, Contract ID, current Contract business version, issued state, and awarded-company author. Existing exact FileVersion membership and Controlled Evidence ownership checks remain mandatory for photo delivery.
6. Owner and appointed Consultant reads keep their existing scope and behavior. No Contractor gains access to another Contractor's reports or private photos.
7. The report is informational only. Reading it does not accept work, create inspection decisions, or affect quantities, IPC, payments, or penalties. No API shape, database schema, notification, email, signature, or external-storage contract is added.

## Files expected to change

- `apps/api/app/Modules/Site/Services/ListScopedDailyProgressReports.php`
- `apps/api/app/Modules/Site/Services/ReadScopedDailyProgressReport.php`
- `contracts/openapi/phases/site.yaml` operation summaries, without changing request/response schemas
- `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php` for the exact-contract synthetic Contractor read grant
- `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` for allowed, denied, foreign-author, exact-photo and preserved Owner/Consultant coverage
- This spec, task checklist, and the BA-E12 evidence row in `specs/008-site-contracts/verification.md`

## Dependencies and unresolved items

- Depends on an Active/Available Contract, current Contract business version, the current awarded-company identity, `site.daily-report.read`, the existing immutable report records, and existing exact private-photo storage.
- This slice treats the awarded Contractor company's active Site Manager grant as sufficient to read its own issued company reports. If policy later requires original-author-only visibility, that narrower rule needs an approved change; it is not inferred here.
- Live browser acceptance depends on the synthetic Site Contract preview prerequisites and seeded Site data. If those prerequisites are unavailable, record that as a deferred acceptance blocker rather than inventing a bypass.

## Deferred bulk verification

- [ ] Run the focused MySQL Site daily-report lifecycle regressions serially against the isolated test database.
- [ ] Verify Contractor own-company list/detail/photo access and concealed rival-company denial; verify existing Owner and appointed Consultant access and unappointed Consultant denial.
- [ ] Validate Site OpenAPI and route inventory; no schema or route change is expected.
- [ ] Run PHP formatting/static analysis, web tests/lint/typecheck/build, and `git diff --check` in the planned bulk phase.
- [ ] Walk the synthetic Contractor, Owner, and Consultant report views in English and Arabic, including empty, unavailable, and denied states, when an approved Active/Available synthetic Contract fixture is available. The current preview Contract remains deliberately locked.
- [ ] Keep E-05/BA-E12 In Progress pending full acceptance and Owner review.
