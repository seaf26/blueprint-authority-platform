# Tasks

## SITE-INSPECTION-REQUEST-CLAIM-01 — active local work; Seaf review pending

- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- **Owned files:** `contracts/schemas/site-contracts.schema.json`, `apps/api/app/Modules/Site/Services/ClaimSiteInspection.php`, `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, and `specs/074-site-inspection-request-claim/{spec,plan,tasks,verification}.md`.
- **Required contracts:** `specs/008-site-contracts/spec.md`; `contracts/openapi/phases/site.yaml`; `contracts/schemas/site-contracts.schema.json`; `contracts/schemas/event-envelope-v2.schema.json`; existing Site source and authorization module contracts.
- **Dependencies:** existing dirty Site runtime and test fixtures; MySQL test database; Node 22 contract and web toolchain.
- **Checks:** focused MySQL claim test RED then GREEN; full Site API file; Site contract validator/tests; Pint; PHPStan; relevant web route tests, Biome, typecheck, build; `git diff --check`.
- **Next dependency:** Seaf reviews the exact verified local result, then integration/owner acceptance of the broader Site workflow. Do not mark Done.

### Checkpoint log

- Spec and plan were created before production edits. TDD RED/GREEN and exact command results are recorded in `verification.md`.
- The full Site API-file check is currently red because the shared disposable MySQL schema lacks `contract_work_items`; no reset was attempted. This task remains active and review pending, not Done.

### Independent isolated verification (2026-10-27; review pending)

- A fresh verifier confirmed `blueprint_authority_goal_20261027` with `SELECT DATABASE()` and ran the exact focused claim coverage through PHPUnit `--no-configuration --bootstrap vendor/autoload.php` with explicit testing/MySQL variables. The ordinary claim path and both concurrency cases passed (`3 tests / 50 assertions`); no shared test schema or `phpunit.xml` defaults were used.
- The broader isolated `tests/Feature/Site` suite also passed (`30 tests / 235 assertions`). The verifier did not rerun the whole `ExecutionAppointmentLookupTest.php`, so this entry does not supersede its historical full-file/shared-schema caveat. Node 22.23.2 contract, relevant Site web, typecheck, and build checks are recorded in the Site verification checkpoint; targeted test-path PHPStan remains red with six static type findings, while production `app/Modules/Site` PHPStan passed.
- This is verification evidence only. The task remains active and Seaf review pending; no story is marked Done.

### Seaf-authorized configured-test checkpoint (2026-10-27; review pending)

- With Seaf's direct instruction to use the configured `_test` schema, the normal `DatabaseMigrations` lifecycle ran only for the focused original-scope tests. No manual reset, schema drop, or `migrate:fresh` command was used.
- `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_open_site_inspection_is_claimed_once_by_an_appointed_engineer_while_programme_is_pending|test_concurrent_site_first_claim_commits_only_one_claim_audit_and_outbox_event|test_distinct_eligible_site_engineers_compete_for_one_claim_and_exactly_one_wins|test_contractor_submits_a_current_inspection_request_with_pinned_evidence_and_it_enters_the_consultant_queue'` passed `4 tests / 64 assertions`.
