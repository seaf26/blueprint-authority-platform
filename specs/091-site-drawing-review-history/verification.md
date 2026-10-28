# SITE-DRAWING-DECISIONS-01 verification

## Scope and environment

- Isolated worktree: `/Users/seafgamel/Documents/Codex/2026-10-28/site-drawing-review-implementation/work/blueprint-authority-platform-site-drawing-review` on `feature/site-drawing-decisions-01`, based on `afcd8606be0f522a653d397c4d515a0082b3bca4`.
- The original `feature/dashboard-login-action-gates` checkout was preserved. Its pre-existing untracked task spec and plan were copied into this worktree only for this task.
- MySQL only. The disposable schemas used only synthetic test data and were removed after final checks.

## Red–green evidence

- RED: `DB_DATABASE=blueprint_authority_site_drawing_20261028_01a16033 php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='consultant_rejection_records|contractor_revision_requires' --no-coverage` ran the two new tests and failed as expected with `400` instead of `201`: the former review controller accepted only `approved-for-field`.
- GREEN: `DB_DATABASE=blueprint_authority_site_drawing_20261028_01a16033 php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='consultant_rejection_records|contractor_revision_requires' --no-coverage` passed `2` tests / `33` assertions after the Site migration/service/controller implementation.
- Final API regression: `DB_DATABASE=blueprint_authority_site_drawing_20261028_01a16033_final php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='contractor_submits_and_an_appointed_consultant_approves|consultant_rejection_records|contractor_revision_requires' --no-coverage` passed `3` tests / `54` assertions.

## Checks

- `composer run format:check`: passed after Pint formatted only `database/migrations/2026_10_28_090000_add_site_drawing_revision_series.php`.
- `composer run analyse`: passed with `0` PHPStan errors.
- `PATH=/opt/homebrew/opt/node@22/bin:$PATH node --test scripts/validate-site.test.mjs`: passed (`33` tests).
- `PATH=/opt/homebrew/opt/node@22/bin:$PATH node scripts/validate-site.mjs`: passed.
- `PATH=/opt/homebrew/opt/node@22/bin:$PATH node scripts/validate-api-contracts.mjs`: passed.
- `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi`: passed for all nine public contract documents. The pre-existing public-health `4XX` response warning remains; it is unrelated to Site drawing review.
- `git diff --check`: passed after the final documentation update.

## Limitations and open decisions

- A full `ExecutionAppointmentLookupTest.php` run was started once, but the Laravel test runner retained no output artifact and remained active against the first disposable schema. It was terminated, is not claimed as a passing check, and the final regression used a separate schema. Both disposable schemas were removed.
- No Penalties rule, rate, formula, charge, payment, provider action, correction command, legal effect, merge, commit, or push was performed.
- Owner acceptance and an independent verification/review remain open.

## Independent verification — 2026-10-28

- The initial series migration was unsafe for permitted legacy data: two existing rows with one Contract, discipline, and drawing number caused MySQL `ERROR 1062` when both were backfilled to revision `1`. The migration now groups that identity into one stable series and assigns ordered revisions by `submitted_at`, then `id`; it also restores the Contract foreign-key index before dropping the new unique key during rollback.
- The revision command accepted a negative parent from one drawing number when a different number already existed in the same Contract and discipline. It now requires the parent drawing number to equal the child drawing number, preserving the exact series identity.
- Fresh MySQL evidence: `DB_DATABASE=blueprint_authority_verify_final_<pid>_<random> php artisan test tests/Feature/Contracts/ExecutionAppointmentLookupTest.php --filter='contractor_submits_and_an_appointed_consultant_approves|consultant_rejection_records|contractor_revision_requires|parallel_site_commands_replay_identical_keys' --no-coverage` passed `4` tests / `147` assertions. `DB_DATABASE=blueprint_authority_verify_final_<pid>_<random> php artisan test tests/Feature/Site/ContractorDrawingSeriesMigrationTest.php --no-coverage` passed `1` test / `2` assertions. Each synthetic schema was dropped after the checks.
- At the independent-verification checkpoint, no Penalties or Payments mutation, charge, provider action, commit, push, merge, or deployment had occurred. Owner acceptance remains open.

## Delivery checkpoint — 2026-10-28

- **Commit:** `7d3b5ed81ca6ab5efedf2280a487d14621aa604d` (`feat(site): record contractor drawing decisions and revisions`).
- **Push:** published to `https://github.com/seaf26/blueprint-authority-platform` on `feature/site-drawing-decisions-01`; `git ls-remote` confirmed the branch points to this commit.
- **Hosted CI:** GitHub Actions run `40599309959` was `in_progress` at the time of recording. Local focused checks and independent review are recorded above.
- **Safety:** original checkout unchanged; branch not merged; no deployment or provider activation. Owner acceptance remains open.


## Broader local API run — 2026-10-28

- DBngin MySQL `8.0.33` was used with disposable schema `blueprint_authority_api_20261028`; SQLite and Docker were not used.
- The full API suite reported `426` tests: `424` passed and `2` failed because the fresh worktree lacked Laravel's ignored `storage/framework/views` cache directory.
- After creating that local ignored directory, the affected `ExampleTest.php` and `PassportGrantFlowTest.php` files passed `7` tests / `37` assertions. The full API suite was not rerun after this environment setup, so the full gate is not claimed green.
- The disposable schema was dropped and verified absent. This environment check does not change the focused Site verification above or mark a Site story complete.
