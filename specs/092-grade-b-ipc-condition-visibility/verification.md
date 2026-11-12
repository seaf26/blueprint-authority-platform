# Grade B IPC review-condition visibility — verification

## Scope and result

Base revision: `ad321e4217541c4f0f15339672fb5470d1018fa1`

Branch: `feature/grade-b-condition-warnings`
Local MySQL schema: `blueprint_authority_grade_b_ipc_warnings_20261028`

The Payments-owned immutable `payment_ipc_claim_lines.condition_snapshot` now appears as the closed `conditions` array on each authorized QS and RE queue line. The dashboard renders its description using the shared `Alert` components and theme tokens. Empty arrays represent Grade A lines. The BFF rejects a missing, malformed, non-open, over-one-item, or unscoped condition projection, and strips unallowlisted properties such as storage locators.

The QS and RE certification commands, their amount/eligibility/payment behavior, decision responses, and decision events are unchanged. The existing IPC submission result and `payments.ipc.submit` outbox event already record `siteGradeConditions` and `siteWarnings`; duplicating that into the current decision contracts would add audit semantics outside E-05.

## TDD evidence

1. RED — from `apps/api`:

   ```sh
   mysql --protocol=TCP -h 127.0.0.1 -P 3306 -uroot -e 'CREATE DATABASE IF NOT EXISTS blueprint_authority_grade_b_ipc_warnings_20261028 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci'
   DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_grade_b_ipc_warnings_20261028 DB_USERNAME=root DB_PASSWORD= ./vendor/bin/phpunit --filter test_qs_and_re_queues_preserve_an_open_grade_b_condition_without_blocking_certification tests/Feature/Payments/CertifyIpcQuantityTest.php
   ```

   Failed as intended: `data.0.lines.0.conditions.0` was `null` instead of the persisted condition snapshot (1 test, 2 assertions).

2. GREEN — same focused command after the projection change: passed (1 test, 10 assertions).

3. Web RED — from `apps/web`:

   ```sh
   node --test scripts/dashboard-data.test.mjs scripts/payment-qs-certification.test.mjs scripts/payment-re-certification.test.mjs
   ```

   Failed as intended because both BFF parsers omitted `conditions` and neither queue rendered the Grade B warning.

4. Web GREEN — with Node 22.23.2:

   ```sh
   PATH=/opt/homebrew/opt/node@22/bin:$PATH node --test scripts/dashboard-data.test.mjs scripts/payment-qs-certification.test.mjs scripts/payment-re-certification.test.mjs
   ```

   Passed: 112 tests.

## Verification commands and results

### Isolated DBngin MySQL API coverage

All commands below ran from `apps/api` with `DB_CONNECTION=mysql`, host `127.0.0.1`, port `3306`, database `blueprint_authority_grade_b_ipc_warnings_20261028`, user `root`, and an empty password. No SQLite or Docker path was used.

```sh
./vendor/bin/phpunit tests/Feature/Payments/SubmitIpcClaimTest.php
```

Passed: 4 tests, 67 assertions.

```sh
./vendor/bin/phpunit --filter 'test_(appointed_contract_scoped_qs_reduces_a_submitted_ipc_and_an_identical_retry_replays_it|qs_command_rejects_wrong_actor_scope_appointment_target_quantity_and_unexplained_reduction_without_writes|full_quantity_certification_accepts_no_reason_and_outbox_failure_rolls_back_all_qs_writes|qs_decision_requires_the_current_completed_three_party_handover)' tests/Feature/Payments/CertifyIpcQuantityTest.php
```

Passed: 4 tests, 85 assertions.

```sh
./vendor/bin/phpunit --filter 'test_(independent_appointed_re_certifies_qs_claim_and_retry_preserves_the_first_clock_origin|re_certification_requires_qs_source_current_scope_and_separate_actor_without_partial_writes|re_queue_is_exact_pending_only_and_omits_actor_ids|qs_and_re_queues_preserve_an_open_grade_b_condition_without_blocking_certification)' tests/Feature/Payments/CertifyIpcQuantityTest.php
```

Passed: 4 tests, 63 assertions.

```sh
./vendor/bin/phpunit --filter 'test_(appointed_qs_lists_only_the_exact_contracts_pending_submitted_quantity_claims|qs_queue_denies_a_revoked_contract_grant_or_execution_appointment|qs_queue_requires_the_current_completed_handover_and_does_not_disclose_another_contract|qs_queue_excludes_a_claim_after_its_qs_decision_is_committed)' tests/Feature/Payments/CertifyIpcQuantityTest.php
```

Passed: 4 tests, 23 assertions.

```sh
composer run format:check
composer run analyse
```

Passed: Pint and PHPStan (0 PHPStan errors). Pint first found and then the repository formatter corrected one new PHPDoc alignment issue.

### Contract and web coverage

From `contracts`, with Node 22.23.2:

```sh
PATH=/opt/homebrew/opt/node@22/bin:$PATH node --test scripts/validate-payments-closeout.test.mjs
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi
PATH=/opt/homebrew/opt/node@22/bin:$PATH node scripts/validate-phase-integration.mjs
```

Passed: 26 payments/closeout tests; OpenAPI lint passed for all 9 public documents; phase integration passed. The only OpenAPI warning is the existing aggregate `/api/v1/health` missing a documented 4xx response.

From `apps/web`, with Node 22.23.2:

```sh
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:foundation
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run typecheck
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint
PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run build
```

Passed: foundation suite 128 tests; Next typecheck; Biome lint (13 existing warnings and 610 existing informational diagnostics, no errors); Next 16.4.2 production build.

`npm run check` remains red on 77 pre-existing repository-wide Biome formatting diagnostics in unrelated external template components, documentation, and vendor styles. The seven owned web files pass targeted `npx biome lint` cleanly.

## Final scope check

- No Site table writes or Site lifecycle changes.
- No Grade B closure command, correction evidence, closure authority, notification delivery, eligibility, quantity, money, ledger, or payment-state change.
- No evidence storage locator is returned by the API queue, BFF projection, or dashboard.
- `git diff --check` passed after the final local documentation update.

## Independent verification — 2026-10-28

Verified commit `ca069576ca25d14def9595420078ccb03dd6c4b3` on `feature/grade-b-condition-warnings` against BA-E05 AC3.

- Isolated DBngin MySQL: Grade B QS-to-RE non-blocking certification and queue scope/denial checks passed, 4 tests / 29 assertions; disposable schemas were removed.
- Web BFF/data and QS/RE queue tests: 112/112 passed, including malformed-condition fail-closed behavior and storage-locator stripping.
- Payments contract tests: 26/26; phase integration and all-nine-document OpenAPI lint passed. The only warning is the existing aggregate health 4xx documentation warning.
- Pint and PHPStan passed. With Node 22, typecheck, Biome lint, and production build passed. `git diff --check` passed.
- Review found no confirmed defect or scope leak. No browser walkthrough was run. The full API feature-file command exceeded its 30-second command window; the verifier reran the targeted new-flow and scoped-access cases instead.
- No verification edits or additional commits were needed. Owner acceptance remains open; no push, merge, or deployment occurred.

## Remaining dependencies

- BA-E05 AC4 is still owner-blocked: define the correction-evidence submitter, accountable reviewer, closure authority, closure evidence requirements, and whether closure requires another inspection.
- Notification delivery remains unselected and out of scope.
- Owner review remains open; no push, merge, deployment, or accepted-evidence-pin update occurred.

## Current-worktree Grade A/B immutability follow-up — 2026-11-05

- The Grade A and Grade B MySQL acceptance cases now attempt both update and delete on the persisted grade decision and accepted quantity, then verify the records remain. The existing database triggers rejected the writes; no runtime behavior changed. Focused serial MySQL verification passed 2 tests / 39 assertions.
- Related focused serial MySQL runs passed the persisted Grade A/B-to-IPC journey (1 / 99) and the open Grade B condition with non-blocking QS/RE certification (1 / 10). Across separate runs: 4 tests / 148 assertions.
- `node --test scripts/dashboard-data.test.mjs` passed 121 / 121; targeted Pint and `git diff --check` passed.
- E-02 remains Review. E-01 and PL-06 dependencies, Owner acceptance, Grade B closure evidence/authority, and notification policy remain open.
