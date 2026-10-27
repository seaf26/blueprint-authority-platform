# Tasks

## SITE-DAILY-REPORT-CORRECTION-PHOTOS-01 — local implementation and verification complete; owner acceptance open

- **Brief and owned areas:** Bind correction-photo uploads to a fresh replacement report ID and its requested business version; retain exact Controlled Evidence pins, existing contract/handover/current-grant checks, opaque IDs, idempotency, immutable history, and transactional correction audit/outbox behavior. Owned files are the Site daily-report photo service/controller and focused feature tests; daily-report OpenAPI and validator; session/CSRF BFF adapter/route, typed dashboard data boundary, dashboard correction form, and focused web tests; this task and verification record only.
- **Required contract:** BA-E12 AC1–4, `specs/070-site-daily-progress-reports/spec.md`, and the existing `DailyProgressReportCommand`, `ReviseDailyProgressReportCommand`, and Controlled Evidence upload contracts.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; preserve all pre-existing modified and untracked work.
- **Result:** Initial reports upload with business version 1 and submit authority. Correction uploads carry a positive explicit business version, require current revise authority when greater than 1, and are only accepted by the correction command when they match the fresh replacement ID and server-derived next business version. The dashboard uploads an optional correction photo before revision and keeps replacement/upload/revision IDs plus the returned opaque FileVersion ID stable until the revision succeeds.
- **Checks:** MySQL selected explicitly; focused MySQL API regressions, PHPStan/Pint, Site contract/OpenAPI validation, focused BFF/adapter routes, changed-file Biome, typecheck, production build, and `git diff --check` are recorded in `verification.md`.
- **Next dependency:** Seaf reviews the exact local result. Do not mark BA-E12 or this story Done; do not commit, push, merge, deploy, or issue grants.

## SITE-DAILY-REPORT-01 — implementation and independent verification complete; owner acceptance open

- **Owned areas:** Site migration, repository, service, controller, route, and MySQL feature tests; Site OpenAPI/fixture updates if the public contract changes; session-bound Next.js BFF routes, typed projection, dashboard form/history, and focused web tests.
- **Required contract:** BA-E12 AC1–4 in the approved user-story backlog; `specs/070-site-daily-progress-reports/spec.md`.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; preserve all modified and untracked work.
- **Acceptance:** complete daily-report facts are persisted with server-derived authorship/time; incomplete attempts remain draft and identify missing fields; current scoped reads deny other Contractors; corrections create immutable linked versions with author, time, and reason.
- **Checks:** failing MySQL tests first; focused Site API tests; PHPStan/Pint; Site schema/validator/OpenAPI checks; focused BFF/UI tests; web lint/typecheck/build; `git diff --check`.
- **Open technical limits:** field bounds and attachment count/size beyond existing platform limits are not specified; preserve exact FileVersion evidence and do not invent business thresholds.
- **Next dependency:** Seaf reviews the exact verified local result. No story is marked Done and BA-E12 remains open until that owner acceptance.

### Storage TDD checkpoint (2026-10-27; implementation remains active)

- RED: `./vendor/bin/phpunit tests/Feature/Site/DailyProgressReportTest.php` failed because `site_daily_reports` and `site_daily_report_commands` did not exist.
- GREEN: the Site-owned daily-report and idempotency-command tables now exist. Issued report rows and all report history deletes are database-immutable; draft rows remain available for the later completeness/issue command. Focused test passed `1 test / 2 assertions`.
- No grants, permissions, source facts, evidence pins, API routes, or dashboard behavior are implemented by this checkpoint. The active task remains incomplete.

### Runtime checkpoint (2026-10-27; implementation remains active)

- RED/GREEN: the existing incomplete-issue test now exercises the Site route; focused MySQL coverage also covers complete issue/server authorship and time, current-grant and wrong-company denial without mutation, idempotency, immutable linked correction, exact controlled photo pin, audit/outbox rows, and scoped Owner/appointed-Consultant read.
- Implemented Site-owned report command/repository/controller paths, exact `daily-report-photo` Controlled Evidence upload binding, and session/CSRF-bound dashboard BFF/form. No grants were issued or modified outside synthetic test setup.
- OpenAPI phase and aggregate paths cover submit, scoped read, and photo upload. The public contract validator's daily-report aggregate-path check now passes; unrelated accepted-evidence pin failures remain in the global validator.
- Remaining active work: independent verification and owner review; the dashboard retains issued history for its current session only because the confirmed scoped read boundary excludes the submitting Contractor.

### Correction dashboard checkpoint (2026-10-27; implementation remains active)

- The session/CSRF-bound BFF now exposes the API correction command. Its exact opaque payload requires a fresh replacement report ID, current report facts, and a non-empty correction reason; no browser-supplied authority or storage metadata is accepted.
- The Site dashboard preserves prior issued entries and offers a reason-required “Revise issued report” action that appends the linked immutable API version. Correction image pins are intentionally not reused: exact evidence ownership is per replacement report/version and a version-two upload route is not part of this brief.
- Focused route tests (6), TypeScript typecheck, focused Biome lint, production build, and `git diff --check` passed after this checkpoint.

### Final implementation and verification checkpoint (2026-10-27; owner acceptance open)

- Independent verification fixed three confirmed issues: the BFF/dashboard preserves and permits completion of incomplete drafts; the public OpenAPI declares the correction command; and stale-source correction attempts are rejected against the latest issued version.
- The follow-up adds the missing session/CSRF-bound correction BFF and reason-required dashboard action. A correction uses a fresh replacement report ID and preserves each prior issued history entry. It does not reuse an earlier report's exact photo pin; replacement-version photo upload is outside this brief.
- Do not assign grants: `site.daily-report.submit`, `site.daily-report.revise`, and `site.daily-report.read` remain inert unless existing grant issuance supplies them. Test grants are synthetic fixture facts only.
- Exact verification evidence and residual caveats are recorded in `verification.md`. This task remains active for owner acceptance; do not mark this story Done.
