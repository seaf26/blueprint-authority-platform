# SITE-DAILY-REPORT-01 verification

## Status

Implementation and independent verification are complete locally on `feature/dashboard-login-action-gates` from baseline `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. The worktree remains intentionally dirty and no commit, push, merge, deploy, provider activation, or grant issuance occurred.

Owner acceptance remains open. BA-E12 and SITE-DAILY-REPORT-01 are not Done.

## SITE-DAILY-REPORT-CORRECTION-PHOTOS-01 local checkpoint (2026-10-27)

- `mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -e 'SELECT DATABASE()' blueprint_authority_goal_20261027` — returned `blueprint_authority_goal_20261027` before any PHPUnit execution.
- RED: `APP_ENV=testing APP_KEY=<synthetic> DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_goal_20261027 DB_USERNAME=root DB_PASSWORD='' ./vendor/bin/phpunit --no-configuration tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter=test_daily_report_correction_photo_upload_binds_the_fresh_replacement_to_its_next_version_before_revision` — failed as expected with `422` because the photo endpoint accepted only `file` and always pinned business version 1.
- GREEN: the same command passed after the bounded change: `1 test / 15 assertions`. The paired non-next-version regression passed: `2 tests / 21 assertions`; a version-three photo cannot create the version-two replacement report.
- `APP_ENV=testing APP_KEY=<synthetic> DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_goal_20261027 DB_USERNAME=root DB_PASSWORD='' ./vendor/bin/phpunit --no-configuration tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='test_(contractor_daily_report_issue_identifies_missing_facts_and_retains_a_draft|contractor_issues_a_complete_daily_report_with_server_authorship_idempotency_audit_and_outbox|daily_report_submission_denies_wrong_company_or_current_grant_without_mutation|daily_report_correction_creates_a_linked_immutable_issued_version|daily_report_correction_rejects_a_stale_source_version|daily_report_photo_upload_is_contract_scoped_and_issue_accepts_only_the_exact_photo_pin|daily_report_correction_photo_upload_binds_the_fresh_replacement_to_its_next_version_before_revision|daily_report_correction_rejects_a_photo_pinned_to_a_non_next_business_version|daily_report_read_requires_exact_current_read_grant_and_owner_or_appointed_consultant_company)'` — passed: `9 tests / 78 assertions`.
- `APP_ENV=testing APP_KEY=<synthetic> DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_goal_20261027 DB_USERNAME=root DB_PASSWORD='' ./vendor/bin/phpunit --no-configuration tests/Feature/Site/DailyProgressReportTest.php` — passed: `1 test / 2 assertions`.
- `./vendor/bin/phpstan analyse app/Modules/Site --memory-limit=1G` — passed; `./vendor/bin/pint app/Modules/Site/Services/UploadDailyProgressReportPhoto.php app/Modules/Site/Http/Controllers/UploadDailyProgressReportPhotoController.php tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` — passed.
- `node --test scripts/validate-site.test.mjs` — passed: `32 tests`; `npm run lint:openapi` — passed, with the existing foundation/Tender OpenAPI warnings and Node 20 deprecation notice only. The validator now proves `businessVersion` is required and positive for `UploadDailyProgressReportPhoto`.
- `node --test scripts/site-daily-report-routes.test.mjs` — passed: `6 tests`; `node --test --test-name-pattern='uploads a correction photograph only for a positive explicit daily-report business version' scripts/dashboard-data.test.mjs` — passed: `1 focused test`.
- `npx biome check scripts/dashboard-data.test.mjs scripts/site-daily-report-routes.test.mjs 'src/app/api/contracts/[contractId]/daily-reports/[reportId]/photos/route.ts' src/server/auth/bff.ts src/server/auth/dashboard-data.mjs 'src/app/(main)/dashboard/site/daily-progress-report-form.tsx'` — passed after formatting only the two changed web route/test files; `npm run typecheck` — passed; `npm run build` — passed; `git diff --check` — passed.

## SITE-DAILY-REPORT-CORRECTION-PHOTOS-01 independent verification (2026-10-27)

- Verified the dedicated MySQL target before PHPUnit: `mysql --protocol=TCP -h 127.0.0.1 -P 3306 -u root -e 'SELECT DATABASE()' blueprint_authority_goal_20261027` returned `blueprint_authority_goal_20261027`. All PHPUnit commands used `--no-configuration`, synthetic `APP_KEY`, and explicit DBngin MySQL variables; SQLite and default PHPUnit configuration were not used.
- `ExecutionAppointmentLookupTest.php` daily-report subset, including initial/draft behavior, scoped issue/read authority, linked immutable revisions, stale-source rejection, version-two correction photo binding, non-next-version rejection, and blank-reason rejection — passed: `10 tests / 82 assertions`.
- `./vendor/bin/phpstan analyse app/Modules/Site --memory-limit=1G` and Pint for the daily-report upload/revision services, controllers, and focused feature test — passed.
- `node --test scripts/validate-site.test.mjs` — passed: `32 tests`; `npm run lint:openapi` — passed with the existing foundation/Tender warnings only. Independent review found the revision API rejected blank reasons while the public schema allowed them; the bounded fix adds `minLength: 1` plus a non-whitespace pattern and its contract assertion.
- `node --test scripts/site-daily-report-routes.test.mjs scripts/dashboard-data.test.mjs` — passed: `94 tests`. The session/CSRF BFF permits only opaque IDs and report facts, correction uploads carry a positive explicit business version, and the dashboard retains replacement/upload/revision IDs and the returned file-version ID for retry. Changed-file Biome passed after formatting the correction route; `npm run typecheck` and `npm run build` passed.
- `git diff --check` — passed. No change was made to initial-report or prior-issued-revision behavior; no commit, push, merge, deploy, grant issuance, or production action occurred.

### Independent verification limitation

- `tests/Feature/Site/DailyProgressReportTest.php` could not run against the approved dedicated schema because an unrelated migration prerequisite (`customer_accounts`) is absent. The schema was not migrated, reset, or otherwise altered. This is an environment limitation, not a daily-report regression; the focused MySQL integration subset above is the conclusive API evidence.

### Remaining limits

- Owner acceptance remains required; BA-E12 and all related stories remain open. No commit, push, merge, deploy, grant issuance, or production change occurred.
- The revision command remains the authoritative next-version check: an authorized correction upload may be staged for a proposed opaque replacement ID, but it cannot be attached unless that ID and business version exactly match the current source's next immutable version.
- The existing dashboard history limit remains: Contractor-issued history is preserved only for the active dashboard session because the scoped read contract intentionally excludes the submitter Contractor. Owner/appointed-Consultant reads remain server-scoped.

## Verified behavior

- Incomplete issue attempts persist a Site-owned draft and return `DAILY_REPORT_INCOMPLETE` with missing facts.
- Complete reports retain server-derived author and submission time, exact contract/date/content, idempotency receipts, Site audit records, and outbox messages in the same transaction.
- Contractor submission requires the current exact-contract `site.daily-report.submit` grant and awarded company; denial and wrong-company paths do not mutate report state.
- Exact JPEG/PNG/WebP evidence is owned by `daily-report-photo`, scoped to the contract/project/company, and pinned to the precise report ID and business version.
- Corrections require `site.daily-report.revise`, a fresh replacement ID, and a non-empty reason. They append an immutable linked issued version and reject stale sources.
- Reads require `site.daily-report.read` plus Owner-company or appointed Execution Consultant-company authority. The submitter Contractor does not gain a read exception.
- The BFF routes are session/CSRF-bound and accept only opaque IDs and report facts. The dashboard permits retrying incomplete drafts and preserves issued entries while adding a reason-required correction action.

## Exact checks

- `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='test_(contractor_daily_report_issue_identifies_missing_facts_and_retains_a_draft|contractor_issues_a_complete_daily_report_with_server_authorship_idempotency_audit_and_outbox|daily_report_submission_denies_wrong_company_or_current_grant_without_mutation|daily_report_correction_creates_a_linked_immutable_issued_version|daily_report_photo_upload_is_contract_scoped_and_issue_accepts_only_the_exact_photo_pin|daily_report_read_requires_exact_current_read_grant_and_owner_or_appointed_consultant_company)'` — passed: 6 tests, 52 assertions.
- `./vendor/bin/phpstan analyse app/Modules/Site --memory-limit=1G` — passed.
- Pint restricted to daily-report-owned API files and route/test integration — passed after formatting.
- `node --test scripts/site-daily-report-routes.test.mjs` — passed: 6 tests.
- `npm run typecheck` — passed.
- Focused Biome lint of daily-report form, correction route, and BFF — passed.
- `npm run build` — passed.
- `node --test scripts/validate-site.test.mjs` — passed: 31 tests.
- `npm run lint:openapi` — passed; pre-existing warnings remain in unrelated foundation/Tender documents.
- `git diff --check` — passed.

## Caveats and residual blockers

- The full serial `tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` run was attempted, but this execution environment did not provide a conclusive completion result: its child process outlived the command capture window. Do not represent the full legacy file as passed; the focused daily-report subset above is the reliable evidence.
- `node scripts/validate-contracts.mjs` still fails on unrelated accepted-evidence pins and stale-operation checks for Tender, Contracts, and pre-existing Site evidence. Its earlier daily-report aggregate-path failures were resolved.
- Repository-wide `npm run lint` still reports numerous pre-existing Tailwind class-order diagnostics outside this slice.
- Report history is retained in the current dashboard session. A submitter Contractor cannot fetch persisted history because the confirmed scoped read boundary intentionally excludes that company. Owner/appointed-Consultant read remains available through the scoped API.
