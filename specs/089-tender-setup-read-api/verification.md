# Verification

## Partial implementation attempt — 2026-10-28

- **Checkout:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-workcopy`, branch `feature/dashboard-login-action-gates`.
- **Implemented but unverified:** added two authenticated GET routes, a read service using the existing exact Platform-company `platform-tender-operations` / `tender.setup.manage` check, repository projections, and feature coverage in `TenderSetupAdministrationTest.php`. No permission vocabulary, grant provisioning, dashboard, data seeds, or thresholds were added.
- **TDD red:** on the disposable MySQL schema `blueprint_authority_tender_setup_read_api_20261028`, the new catalog-read test first failed with HTTP 404 because the route did not exist. This confirmed the missing behavior before implementation.
- **Verification blocked:** after implementation, `DB_DATABASE=blueprint_authority_tender_setup_read_api_20261028 DB_PORT=3306 ./vendor/bin/phpunit --filter 'test_current_platform_operator_can_read_the_complete_work_field_catalog_including_retired_entries|test_current_platform_operator_can_read_criteria_history_and_active_version_for_only_the_exact_pair|test_tender_setup_reads_deny_missing_revoked_wrong_role_and_wrong_scope_authority_without_disclosing_records'` ran zero assertions. MySQL migrations failed with error 3675 (`controlled_file_download_audits` could not be created because the host disk was full). At that point the host had approximately 125–130 MiB free. The API, tests, OpenAPI, and PHP quality checks are therefore not verified.
- **Cleanup check:** a later read-only MySQL check confirmed the disposable schema was absent and `blueprint_authority_app` had no grant for it. Existing databases/grants were not changed. Docker image pull was canceled; no container was created. Docker must not be used as a fallback.
- **Static syntax/whitespace checks:** `php -l` passed for both controllers, the service, repository contract/implementation, feature test, and `apps/api/routes/api.php`. `git diff --check` exited 0 for the current working tree; these checks do not establish API correctness.
- **Required next step at the initial stop:** after storage recovered, inspect the exact diff, rerun focused MySQL tests, finish OpenAPI/contract work, and verify the result. This was subsequently completed as recorded below. Do not mark any story or gate Done.

The work-field values, criteria content, threshold, first Platform administrator, protected grant-provisioning flow, and owner acceptance remain outside this implementation attempt.

## Contract checkpoint — 2026-10-28

- Added OpenAPI GET definitions and closed response schemas for the protected setup catalog and exact Project + Work Field criteria history. The focused validator was added first and failed as expected because the operation was absent; a first Redocly bundle also caught two missing YAML closing braces, which were corrected.
- `ruby -ryaml -e 'YAML.load_file("contracts/openapi/phases/tender.yaml"); puts "Tender OpenAPI YAML parsed"'` passed, and `git diff --check` passed. This proves YAML syntax only.
- The corrected focused validator could not run: Node failed to create its temporary directory with `ENOSPC`. The M2 mount returned I/O error when used as an alternate temp location. OpenAPI schema validation and contract tests remain unverified.
- At this initial checkpoint, the host disk remained at 100 percent with about 101 MiB available, so no further migrations/builds were attempted until it recovered.

## Resumed verification after DBngin recovery — 2026-10-28

- Host storage recovered to 1.3 GiB free; DBngin MySQL 8.0.33 at `127.0.0.1:3306` accepted connections again. The earlier schema attempt left one empty, unregistered schema directory; it was confirmed empty and removed. No Docker container was created.
- **Fresh isolated MySQL verification:** schema `blueprint_authority_tender_setup_read_verify_20261028`; `TenderSetupAdministrationTest.php`, `TenderPackagePublicationTest.php`, and `TenderPrequalificationSubmissionTest.php` passed together: **40 tests / 373 assertions**. This included the two new read operations, denial before disclosure, inactive catalog entries, exact active version, and a foreign-project criteria version that must not appear in another Project + Work Field response.
- A separate focused setup run also passed **11 tests / 119 assertions**; the related publication and prequalification files passed **29 tests / 243 assertions**. Both temporary databases created by this task were dropped after verification.
- **Static checks:** `php -l` passed for all changed PHP files; scoped Pint passed; scoped PHPStan passed with 0 errors; `git diff --check` passed.
- **Contracts:** `scripts/validate-tender.test.mjs` passed **28/28**; `validate-tender.mjs` passed; `validate-api-contracts.mjs` passed; `validate-phase-integration.mjs` passed after adding the three already-existing IPC routes to aggregate `v1.yaml`; Redocly lint passed all **9** public OpenAPI documents. The inherited `/api/v1/health` missing-4XX warning and Redocly update notices remain.
- **Full contract suite:** `npm test` ran **409 tests: 407 passed, 2 failed**. The failures are the existing accepted PL-01 evidence-pin assertions. A focused coverage run passed **18/20** and reported stale or mismatched accepted pins in EV-TENDER, EV-CONTRACTS, EV-SITE, and EV-PAYMENTS. No accepted evidence pin or baseline was rewritten. These findings remain open in `specs/020-accepted-coverage-refresh/` and `specs/073-pl01-evidence-reconciliation/`.
- Coordinator review confirmed the read service reuses the current exact Platform-company setup grant, authorizes before repository reads, returns only setup fields and exact-pair supplied criteria, and adds no privilege, scoring logic, cached projection, or mutation. No separate review chat was created, per Seaf's instruction to defer review to the end.

Seaf's final story/gate acceptance remains open. No commit, push, merge, deployment, provider activation, real payment, or live account operation occurred.

- A no-temp Ruby structural probe parsed the OpenAPI document and confirmed both new operation IDs, BearerAuth requirements, 200 response schema references, and 403 responses. This is a narrow structural check, not a replacement for Redocly or the Node contract test.

## Fresh checkpoint after disk recovery — 2026-10-28

- Host has 7.4 GiB free; DBngin MySQL 8.0.33 is listening on `127.0.0.1:3306`. Docker was not used.
- Created previously absent disposable schema `blueprint_authority_tender_setup_recheck_20261028`. `TenderSetupAdministrationTest`, `TenderPackagePublicationTest`, and `TenderPrequalificationSubmissionTest` passed: **40 tests / 373 assertions**. This schema was created solely for this check and is scheduled for cleanup after the run.
- Node 24.19.0: Tender contract tests passed **28/28**; Tender, aggregate API contract, and phase integration validators passed. Redocly lint passed all **9** public OpenAPI documents with the existing health endpoint missing-4XX warning.
- Full `npm test` still fails on the two accepted PL-01 coverage-pin assertions. They report stale or mismatched exact pins for EV-TENDER, EV-CONTRACTS, EV-SITE, and EV-PAYMENTS. No accepted pin or baseline was edited. This remains a project-level evidence-reconciliation issue.
- Fresh API PHPStan passed with 0 errors. Initial Pint reported only import order in `routes/api.php`; Pint fixed it and the rerun passed. `git diff --check` passed.
- The separate original checkout remains clean. Task/story acceptance and final review remain open; this checkpoint is not a Done claim.
