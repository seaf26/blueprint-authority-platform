# Verification

## Local checkpoint — review pending

- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- **Ending revision:** unchanged; no commit, push, merge, deployment, provider activation, or browser action occurred.
- **Scope:** aligned the existing successful claim's transactional outbox payload with the existing `SiteCommittedEvent` envelope. The contract now permits the already-pinned `site.ir.claim` transition, and the service emits the schema's existing `site-contract` / `1.0.0` producer identity.

## TDD evidence

1. **RED** — before production edits:

   ```sh
   ./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter test_open_site_inspection_is_claimed_once_by_an_appointed_engineer_while_programme_is_pending
   ```

   Failed as intended: the new assertion expected `['name' => 'site-contract', 'version' => '1.0.0']`; the persisted claim event was `['name' => 'site', 'version' => '0.1.0']` (`1 test`, `10 assertions`).

2. **GREEN** — after changing only the claim producer fields and adding the existing claim transition to `SiteCommittedEvent`:

   ```sh
   ./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter test_open_site_inspection_is_claimed_once_by_an_appointed_engineer_while_programme_is_pending
   ```

   Passed: `1 test`, `16 assertions`.

## Checks

| Command | Result |
| --- | --- |
| `node --test scripts/validate-site.test.mjs` | Passed: `32` tests. |
| `node scripts/validate-site.mjs` | Passed: Site fixture facts and transitions are coherent. |
| `node -e 'JSON.parse(require("node:fs").readFileSync("schemas/site-contracts.schema.json", "utf8")); console.log("site-contracts.schema.json: valid JSON")'` | Passed. |
| `php -l ../apps/api/app/Modules/Site/Services/ClaimSiteInspection.php` | Passed: no syntax errors. |
| `git diff --check` | Passed: no whitespace errors. |
| `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` | **Not green:** recorded result was `55` tests, `54` passed, `1` failed because the shared disposable test database lacked `contract_work_items`. No reset or repair was attempted to avoid interfering with other work. |

No web files changed, so web lint/type/build was not run after the shared MySQL test-environment failure. The full API suite, Pint, PHPStan, and web checks remain required before owner acceptance.

## Acceptance coverage and limits

- Existing MySQL RED/GREEN proof covers claim state, audit, and one committed outbox payload with the exact claim transition and producer identity.
- The existing Site source, scope, idempotency, unique-claim, and row-lock behavior was not broadened or altered.
- The Site contract tests keep approved drawing/evidence, current Design revision, scoped engineer eligibility, and concurrency rules under the current contract fixture.
- The shared test schema failure means this is not an accepted or fully verified deliverable. Seaf review and a clean isolated MySQL verification run are pending.

## Independent verification — 2026-10-27 (review pending)

- **Starting and ending revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; HEAD was unchanged. No commit, push, merge, deployment, provider change, database mutation, reset, clean, rebase, or browser action occurred.
- **Scope reviewed:** the listed schema, claim service, focused feature test, approved Site contract, and this task's specification material. The worktree contains extensive unrelated tracked and untracked work, including the existing Site runtime; it was preserved.
- **Independent finding fixed:** the candidate schema had replaced the pre-existing `site.ir.assign` command enum value with `site.ir.claim`. Restored `site.ir.assign` and retained `site.ir.claim`; the established committed-event transition remains `site.ir.claim`. No other command or transition was removed.
- **Static review result:** `ClaimSiteInspection` continues to create claim state, mark the request, append `site.ir.claim` audit data, and append the `workflow.transition.committed` outbox row inside one `DB::transaction`. Its producer is `site-contract` / `1.0.0`; the event envelope, source/result references, and empty claim evidence array validate against `SiteCommittedEvent`. The focused API test asserts the producer and `site.ir.claim` transition, and existing focused tests cover first-claim and distinct-engineer races.

| Command | Independent result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-site.test.mjs` | Passed under Node `v22.23.2`: `32` tests. |
| `/opt/homebrew/opt/node@22/bin/node scripts/validate-site.mjs` | Passed under Node `v22.23.2`: Site facts and transitions are coherent. |
| representative `SiteCommittedEvent` AJV validation matching the claim service payload | Passed under Node `v22.23.2`. |
| `node -e 'JSON.parse(...)'` for `site-contracts.schema.json` | Passed: valid JSON. |
| `php -l app/Modules/Site/Services/ClaimSiteInspection.php` and `php -l tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` | Passed: no syntax errors. |
| `git diff --check` plus no-index whitespace check for the untracked claim service | Passed: no whitespace errors. |
| `npm run validate` | **Not green:** unrelated PL-01 evidence-pin and stale API-operation failures (`EV-TENDER`, `EV-CONTRACTS`, and `EV-SITE`); none identify the claim producer, claim transition, or restored command enum. |

## Remaining limitations

## Seaf-authorized configured-test recheck — 2026-10-27

- The original 074 focused acceptance coverage was re-run using Seaf's configured `blueprint_authority_platform_test` schema and only Laravel's normal `DatabaseMigrations` lifecycle. No manual reset, schema drop, or `migrate:fresh` command was issued.
- The exact focused command passed `4 tests / 64 assertions`: valid pinned submission and eligible queue visibility; ordinary first claim/audit/outbox; same-engineer race; and distinct eligible-engineer race.
- The workflow remains local and review pending. No owner acceptance or story completion is implied.

- Per the independent-verification scope, no PHPUnit/MySQL command ran and the shared disposable MySQL schema was not reset, repaired, or recreated. The earlier implementer-recorded focused RED/GREEN (`1` test; GREEN `16` assertions) and full-file `54/55` failure caused by missing `contract_work_items` remain evidence from that earlier run, not this run.
- The broad contract validator remains blocked by the unrelated PL-01 evidence failures above. A clean isolated MySQL run, supported Node 22 validation, full API/static checks, and Seaf review are still required. This task remains active and review pending; do not mark Done.

## Fresh independent verification — 2026-10-27 (review pending)

- **Revision and environment:** inspected the dirty local `feature/dashboard-login-action-gates` worktree at `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. The configured `blueprint_authority_platform_test` database was used only through Laravel's normal `DatabaseMigrations` lifecycle. No manual reset, schema drop, `migrate:fresh`, commit, push, merge, deployment, or unrelated-file change occurred.
- **Independent code/contract result:** no 074 defect was found. Submission resolves the active signed Contract work item, current Consultant-approved Design revision through the approved Contractor drawing, and exact Controlled Evidence ownership/scope pins. The scoped queue requires the current Consultant execution grant, appointment, Contract/project/discipline scope, and still-current sources. Claim locks the Contract and inspection request, relies on the unique inspection-request claim constraint, and writes claim state, audit, and `workflow.transition.committed` outbox row inside the same transaction. The persisted event uses contract-required producer `site-contract` / `1.0.0` and transition `site.ir.claim`.

| Command | Independent result |
| --- | --- |
| `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_open_site_inspection_is_claimed_once_by_an_appointed_engineer_while_programme_is_pending|test_concurrent_site_first_claim_commits_only_one_claim_audit_and_outbox_event|test_distinct_eligible_site_engineers_compete_for_one_claim_and_exactly_one_wins|test_contractor_submits_a_current_inspection_request_with_pinned_evidence_and_it_enters_the_consultant_queue'` | Passed: `4` tests / `64` assertions. |
| `./vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter 'test_inspection_submission_replays_only_the_same_command_fingerprint|test_parallel_site_commands_replay_identical_keys_and_conflict_changed_fingerprints_without_duplicate_writes|test_site_commands_rollback_state_and_receipts_when_audit_or_outbox_persistence_fails|test_inspection_submission_rejects_changed_contract_item_superseded_drawing_and_foreign_evidence|test_site_inspection_cannot_be_claimed_without_a_matching_scoped_grant|test_site_claim_is_rejected_after_a_newer_design_revision_supersedes_the_pinned_revision|test_site_queue_hides_an_open_request_after_its_design_revision_is_superseded|test_inspection_submission_requires_the_current_contractor_grant_and_matching_discipline|test_contractor_sees_only_current_signed_work_items_and_approved_field_drawings_for_inspection'` | Passed: `9` tests / `161` assertions. |
| `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-site.test.mjs && /opt/homebrew/opt/node@22/bin/node scripts/validate-site.mjs` | Passed under Node `v22.23.2`: `32` tests; Site facts and transitions coherent. |
| `./vendor/bin/pint --test app/Modules/Site/Services/ClaimSiteInspection.php app/Modules/Site/Services/SubmitSiteInspection.php app/Modules/Site/Services/SiteInspectionQueue.php app/Modules/Site/Repositories/Eloquent/EloquentSiteInspectionRepository.php` | Passed. |
| `./vendor/bin/phpstan analyse app/Modules/Site --memory-limit=1G --no-progress` | Passed: `0` errors. |
| `git diff --check` plus no-index whitespace check for untracked `ClaimSiteInspection.php` | Passed. |

- **Limit:** this is a fresh focused verification of the original 074 submission/queue/claim scope, not owner acceptance or completion. The wider dirty-worktree suites and unrelated later Site grades, RFIs, reports, and meeting-minutes workflows were intentionally not reverified here. Seaf review remains required; keep the task active.
