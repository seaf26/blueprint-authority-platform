# PL-10 shared contract and CI integration gates — local verification

## Focused API gate expansion — implementation added, verification deferred

- The focused MySQL/Redis API step now runs before the full API suite, for an earlier signal on authorization, version, and transaction boundaries.
- Added Tender opening configuration, Tender bid-deadline/revision, and Payments IPC quantity certification feature classes to the focused step. The additions cover the effective deadline/opening guard and current IPC quantity workflow alongside existing foundational, Identity, Evidence, Design, and Tender publication checks.
- Extended `contracts/scripts/validate-ci-gates.test.mjs` to require those paths and their position before the full API suite.
- No tests, YAML parser, local services, or hosted workflow were run for this update. PL-10 remains open pending the final source-validation batch, MySQL/Redis hosted run, and independent review.

## Passport CI key setup correction — 2026-10-28

- The hosted API run `40620570486` failed 195 tests with `LogicException: Invalid key supplied` at Passport `actingAs()` calls. The API job generated Laravel's application encryption key but did not generate the Passport RSA signing pair.
- Added `php artisan passport:keys --force --no-interaction` before the API feature suite, plus a workflow contract regression test requiring key generation before the first `php artisan test` step.
- **RED:** `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-ci-gates.test.mjs` failed the new regression because the workflow had no Passport key step.
- **GREEN:** after the workflow update, the same Node 22 test passed **5/5**. YAML parsing and `git diff --check` passed.
- With ephemeral Passport keys generated locally, isolated DBngin MySQL 8.0.33 database `blueprint_ci_passport_20261028` ran `ReadCompanySubscriptionTest.php` and `ContractSiteHandoverTest.php`: **12 tests / 136 assertions passed**. The disposable schema was dropped afterward. No Docker or SQLite was used.
- This change fixes the Passport setup failure only. The same hosted run also has an independent `contracts` job failure in PL-01 accepted evidence pins; those pins were preserved and remain an owner-review item. The workflow change still needs a fresh GitHub run before its hosted result is known.

**Status:** Local CI workflow proposal and configuration test verified on `feature/dashboard-login-action-gates` at baseline `eacc924a9a18b895b1e87480dfb3854ac8e0a690`; **not Done and not accepted**. No commit, push, merge, deployment, provider activation, notification, payment, external browser use, or evidence-hash refresh occurred.

## Implemented gates

- `.github/workflows/ci.yml` uses PHP 8.3 and Node 22, read-only GitHub permissions, and disposable MySQL 8.4/Redis 7.4 services only.
- The API job retains format, static analysis, and the full API suite, and now makes a MySQL-backed focused suite explicit: Foundation, Projects, IdentityAccess, ControlledEvidence, Design registration/transmittal, and Tender. Those fixed fixtures exercise organization/project/grant scope, exact versions and record states, transaction/outbox effects, and optimistic-concurrency paths.
- The contracts job runs the aggregate mutation suites, the PL-10 workflow-gate test, all aggregate contract/fixture validators, and OpenAPI lint. The all-contract validator remains required and fails visibly on the unresolved T-01 Tender evidence decision.
- The web job retains foundation tests, lint, typecheck, and production build under Node 22.
- `contracts/scripts/validate-ci-gates.test.mjs` fails if the workflow loses its supported runtimes, disposable services, focused API paths, OpenAPI lint, web gates, or mandatory all-contract validator. It rejects `continue-on-error: true` and an explicit false condition.

## Checks run

| Command | Result |
| --- | --- |
| Ruby Psych parse of `.github/workflows/ci.yml` | Pass: YAML is valid and has `api`, `contracts`, and `web` jobs. `actionlint` is not installed locally. |
| `git diff --check -- .github/workflows/ci.yml contracts/scripts/validate-ci-gates.test.mjs specs/054-pl-10-ci-integration-gates` | Pass. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-ci-gates.test.mjs` | Pass: 3/3. Red state was observed before the workflow update: the focused API gate was absent. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | Expected fail only: PL-01 evidence `EV-TENDER/BA-T09#1`, `#3`, and `#4` report a stale or fabricated API operation after the unreviewed T-01 Tender OpenAPI change. The gate remains required. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi --prefix contracts` | Pass: 9 public OpenAPI documents. Existing warning: health operation has no 4xx response. |
| `composer run --working-dir=apps/api format:check` | Pass. |
| `composer run --working-dir=apps/api analyse` | Pass: 0 errors. |
| `composer run --working-dir=apps/api test` | Pass on local SQLite: 168 tests, 1,044 assertions. |
| `php artisan test` for the exact focused CI paths | Pass on local SQLite: 86 tests, 730 assertions. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run test:foundation --prefix apps/web` | Pass: 33/33. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint --prefix apps/web -- --max-diagnostics=1` | Exit 0 with existing class-order diagnostics (6 warnings, 607 infos); no files were changed. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run typecheck --prefix apps/web` | Pass. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH NEXT_TELEMETRY_DISABLED=1 npm run build --prefix apps/web` | Pass. |

## Open gaps and limits

- Docker is installed but its daemon is unavailable locally. The MySQL/Redis API commands could not be run; local SQLite passing results are not proof of MySQL transaction, lock, or concurrent-client behaviour. The proposed CI job is intentionally MySQL-backed for that reason.
- `node --test contracts/scripts/validate-contracts.test.mjs contracts/scripts/validate-ci-gates.test.mjs` did not reach a final result after more than one minute locally; the PL-10 test itself passed separately under Node 22. This pre-existing aggregate mutation-suite runtime issue remains a hosted-CI risk and must not be represented as passing.
- The required all-contract validator is red only on the known unapproved Tender OpenAPI/evidence-hash mismatch. PL-10 does not edit `contracts/coverage/**` or refresh any evidence hash.
- CI configuration is a local proposal until a hosted run occurs. CI supports review and cannot infer Seaf's acceptance.

## Next dependency

Seaf must review the T-01 Tender OpenAPI/evidence-hash decision. After any approved evidence action, run this workflow on the current revision and have an independent verifier review the hosted result. Do not mark PL-10 Done before Seaf’s review.

## Independent verification checkpoint — 2026-10-26

This is an independent local audit of the current dirty workcopy, not a hosted CI result or Owner acceptance. No commit, push, merge, deployment, provider activation, browser use, evidence-hash refresh, or change under `contracts/coverage/**` occurred.

### Correction made in PL-10-owned scope

`contracts/scripts/validate-ci-gates.test.mjs` previously checked mostly for source-string presence. It now has four passing tests that also prove the API and web job working directories, both service port mappings and health checks, the MySQL/Redis environment on *both* API test steps, all exact focused API paths, API format/PHPStan commands, mandatory aggregate-validator ordering, all nine linter document paths, web foundation/lint/type/build gates, read-only workflow permissions, and absence of `continue-on-error`, conditional skips, and `secrets.*`. The workflow remains unchanged by this checkpoint; the test coverage was the defect corrected.

### Fresh command evidence

| Command | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-ci-gates.test.mjs` | Pass: 4/4 PL-10 workflow-gate tests. |
| `/usr/bin/ruby -r yaml -e '…' .github/workflows/ci.yml` | Pass: valid YAML with exactly `api`, `contracts`, and `web` jobs. `actionlint` is not installed locally. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | Pass: all 9 public OpenAPI documents lint. Existing warning only: health operation has no 4xx response. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | Required gate fails as intended, and only on the known T-01/PL-01 evidence mismatch: `EV-TENDER/BA-T09#1`, `#3`, and `#4` report a stale or fabricated API operation. This is distinct from the passing OpenAPI lint result and was not bypassed. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs contracts/scripts/validate-ci-gates.test.mjs` | Incomplete locally: PL-10's four tests reported pass, but the aggregate mutation command produced no final TAP summary before this host's 30-second command window ended. It is not recorded as passing. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH /opt/homebrew/opt/node@22/bin/npm run test:foundation --prefix apps/web` | Pass: 33/33. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH /opt/homebrew/opt/node@22/bin/npm run lint --prefix apps/web` | Exit 0 with existing 6 warnings and 607 infos; no files changed. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH /opt/homebrew/opt/node@22/bin/npm run typecheck --prefix apps/web` | Pass. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH NEXT_TELEMETRY_DISABLED=1 /opt/homebrew/opt/node@22/bin/npm run build --prefix apps/web` | Pass. |
| `git diff --check -- .github/workflows/ci.yml contracts/scripts/validate-ci-gates.test.mjs specs/054-pl-10-ci-integration-gates/` | Pass. |

### Limitations and remaining dependencies

- This host has Node 22 but no discoverable PHP or Composer executable, and Docker Desktop's client cannot reach a daemon (`docker info` exit 1). The API format, PHPStan, full suite, and focused suite were therefore not rerun locally; no local SQLite result is offered as MySQL evidence. The GitHub workflow's MySQL 8.4/Redis 7.4 health-checked services remain the relevant test environment.
- The selected suites contain stable synthetic organisations/accounts, signers, IDs and version assertions. However, the Design/Tender setup includes relative `now()` values without `setTestNow`, `freezeTime`, or `travelTo`. The “fixed clocks” portion is not independently satisfied and belongs to the API test owners; PL-10 does not change their files.
- The all-contract validator remains red only because of T-01's unreviewed Tender OpenAPI/evidence hash; its failure is required and visible. T-01 evidence refresh awaits Seaf review.
- No hosted workflow has run because this branch has not been pushed. CI configuration is still a local proposal and cannot establish Owner acceptance.

### Next dependency

Seaf must review the T-01 Tender OpenAPI/evidence-hash decision, and the API owners must decide whether to freeze the remaining relative clocks in the selected focused suites. Then run the exact workflow on the current revision with GitHub's MySQL/Redis services and have a fresh independent reviewer inspect the hosted result. PL-10 remains **not Done**.

## Deterministic-clock implementation checkpoint — 2026-10-26

This is a local API-test implementation checkpoint on `feature/dashboard-login-action-gates`, not fresh independent verification, a hosted CI result, or Owner acceptance. No commit, push, merge, deployment, provider activation, browser use, payment, notification, or change under `contracts/coverage/**` occurred.

### Changed files and scope

- `apps/api/tests/Feature/Design/DesignDrawingRegistrationTest.php`
- `apps/api/tests/Feature/Design/DesignTransmittalTest.php`
- `apps/api/tests/Feature/Tender/TenderPackagePublicationTest.php`

Each class freezes Carbon at `2026-10-26 09:00:00` immediately after its parent setup and clears the test clock at the start of teardown. The scope is deliberately each complete feature-test class, because its common setup and helper fixtures use `now()` for synthetic appointments, grants, evidence, drawing/revision, transmittal, freeze, and tender-publication timestamps. Existing authorization, exact-version, signature, transaction/outbox, idempotency, and concurrency assertions were not weakened or changed.

### Fresh local command evidence

| Command | Result |
| --- | --- |
| `php artisan test tests/Feature/Design/DesignDrawingRegistrationTest.php tests/Feature/Design/DesignTransmittalTest.php tests/Feature/Tender/TenderPackagePublicationTest.php` | Pass: 59 tests, 642 assertions (before and after the clock change). |
| `vendor/bin/pint --test tests/Feature/Design/DesignDrawingRegistrationTest.php tests/Feature/Design/DesignTransmittalTest.php tests/Feature/Tender/TenderPackagePublicationTest.php` | Pass after applying the targeted formatter. |
| `composer run format:check` | Pass. |
| `composer run analyse` | Pass: 0 errors. |
| `composer run test` | Pass on configured in-memory SQLite: 168 tests, 1,044 assertions. |
| `docker info` | Unavailable locally (exit 1): Docker daemon cannot be reached. |

### Remaining limitation

PHP 8.3 and Composer are available locally, but Docker's unavailable daemon prevents the CI-equivalent MySQL 8.4/Redis 7.4 run. The SQLite checks above do not prove MySQL locking, transaction, or concurrent-client behavior. The exact focused API command must still be run with CI's health-checked MySQL/Redis services and independently reviewed before any PL-10 completion or Owner acceptance claim.

## Current-workcopy test checkpoint (2026-10-27)

- `php artisan test` in `apps/api/` — **273/273 passed, 1,828 assertions** against the configured MySQL test database.
- `npm run test:foundation` in `apps/web/` — **75/75 passed**.
- `npm test` in `contracts/` — **363/365 passed**. The two failures are the known PL-01 accepted EV-TENDER/EV-SITE and EV-CONTRACTS evidence-pin/operation-reference mismatch checks. Accepted pins were not edited.
- Web typecheck, targeted Biome, and production build passed. Contract OpenAPI lint passed for all 9 public documents with pre-existing warnings. The full contract suite ran on Node 20.20.2 here; CI pins Node 22.
- This is local evidence only. No hosted CI run occurred; CI remains a proposal and this task remains pending owner review.

## Site aggregate OpenAPI registration (2026-10-27; pending end review)

- Registered the eight Site operations missing from `openapi/v1.yaml` as direct path-item references to the Site phase document: Contractor drawing submit/review; Consultant queue and atomic claim; Contractor submission options and evidence upload; Consultant inspection photos; Contractor correction evidence. Existing Site read, submission, Grade C/D and correction-resubmission paths remain registered.
- The all-five phase integration validator now compares all 128 aggregate operations with the nine public documents and passes for the current synthetic lineage. The contract index documentation now reports 128 aggregate operations.
- The accepted EV-TENDER/EV-SITE and EV-CONTRACTS evidence snapshots/pins were not changed. Their existing operation-reference mismatch remains a separate owner-reviewed evidence-refresh dependency; this local registration does not accept or close those requirements.
- The NCR response/closure implementation remains blocked until an approved response deadline source exists for the required `late` fact. This patch makes no deadline, payment, Penalty Engine, or closure decision.

## Fresh-checkout Laravel view-cache bootstrap — 2026-10-28

- A fresh local checkout initially lacked `apps/api/storage/framework/views/`, which caused the full API run to report 424/426: two error-page cases failed because Laravel had no compiled-view cache directory. The GitHub workflow already creates this directory before testing.
- Root `.gitignore` now ignores generated files under `apps/api/storage/framework/views/` but preserves its `.gitkeep`; runtime caches remain ignored. This makes local test setup match CI without requiring a manual `mkdir`.
- Red evidence: the prior fresh-checkout full API run failed the affected `ExampleTest.php` and `PassportGrantFlowTest.php` cases before the directory existed.
- Green evidence: with DBngin MySQL 8.0.33 and disposable schema `blueprint_authority_view_cache_20261028`, `php artisan test tests/Feature/ExampleTest.php tests/Feature/PassportGrantFlowTest.php --no-coverage` passed **7 tests / 37 assertions**. The database was dropped and verified absent. No SQLite or Docker was used.
- The full API suite has not been rerun after this setup fix. The current hosted full-suite workflow and PL-10 acceptance remain open; no story or gate is marked Done from this focused result.
