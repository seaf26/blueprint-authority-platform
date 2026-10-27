# Tasks

- [x] Add read-only catalog and exact Project + Work Field criteria-version projections for the setup operator.
- [x] Enforce the existing exact Platform-company Tender setup grant on both reads; deny before data disclosure.
- [x] Add isolated-MySQL tests for active/inactive catalog data, exact criteria pair, and missing/revoked/wrong-scope authority.
- [x] Publish matching Tender OpenAPI contracts and focused validator coverage in the phase and aggregate documents.
- [x] Complete a fresh clean-schema verification pass and coordinator diff review. A separate review chat was omitted per Seaf's instruction to defer review to the end.
- [ ] Leave Tender story/gate and Seaf's end review open.

## Current checkpoint — 2026-10-28

- Two read routes, services, repository queries, and MySQL feature cases have been added. The initial red check saw the new route return 404.
- PHP syntax checks passed for all changed PHP files, and `git diff --check` passed.
- The initial post-implementation run stopped at MySQL migrations when the host volume was full. After the host recovered to 1.3 GiB free, a fresh isolated schema passed this slice and its Tender regressions. OpenAPI/contract checks and the coordinator diff review are recorded in `verification.md`.
- Both task-created schemas were dropped afterward. Seaf's story/gate acceptance remains open.

## Coding checkpoint — 2026-10-28

- **Starting tree:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-workcopy`, branch `feature/dashboard-login-action-gates`, base `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. Existing tracked and untracked implementation remains preserved.
- **Files owned:** additive Tender read controllers/services/repository methods, `apps/api/routes/api.php` only for these GET routes, Tender tests, Tender OpenAPI/contract tests, and this task's evidence files. No Identity grant-provisioning, dashboard, existing unrelated routes, or environment/seed changes.
- **Planned routes:** read full setup work-field catalog and list immutable criteria versions with current active selection for an exact Project + Work Field. Route names and shapes must follow the existing API vocabulary.
- **Required checks:** isolated MySQL, exact setup and relevant Tender regression tests, Pint, scoped PHPStan, focused OpenAPI tests/lint, and `git diff --check`.
- **Hard limits:** use the same active Platform company grant required by setup mutation; do not add a grantor permission or create the first platform grant. No placeholder catalog/rubric values or thresholds.
- **Next step:** after the host disk is restored, rerun the MySQL feature tests on a fresh isolated schema, run the OpenAPI contract test and Redocly lint, finish any findings, and perform a fresh independent verification.
