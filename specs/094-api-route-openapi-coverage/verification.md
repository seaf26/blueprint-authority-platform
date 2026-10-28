# API route/OpenAPI coverage — local checkpoint

## Result

- Laravel inventory: 138 customer-facing `api/v1` operations, generated from `php artisan route:list --json` into the committed minimal method/URI/name fixture.
- The API test compares that fixture to Laravel's live route collection, so a route addition, removal, method, URI, or name drift fails the API CI job.
- The Node-only contracts job consumes the fixture; it does not invoke PHP or require Composer/vendor.
- Corrected 48 existing Site aggregate registrations from phase-local paths to their external `/api/v1/...` paths. Each remains a `$ref` to the existing Site phase operation.
- The aggregate integration comparator applies the same Site phase-local to aggregate `/api/v1` mapping.
- The version-1 exception fixture permits only the exact remaining accepted gaps. Any new or stale gap fails the validator.

## Checks

- `cd apps/api && php artisan test tests/Feature/Foundation/ApiRouteOpenApiInventoryTest.php --no-coverage` — passed: 1 test, 1 assertion; live Laravel routes match the committed inventory.
- Parent integration — `APP_ENV=testing DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_goal_20261028_full DB_USERNAME=root DB_PASSWORD= php artisan test --no-coverage` — passed: **427 tests, 3,529 assertions** on DBngin MySQL 8.0.33. This full-suite run began before the route-inventory test was added; the route-inventory test was separately verified below. The disposable database was dropped afterward and confirmed absent.
- `cd contracts && /Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --test scripts/validate-api-route-openapi-coverage.test.mjs` — passed: 5 tests, including duplicate and missing-reason registry denials.
- `cd contracts && /Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node scripts/validate-api-route-openapi-coverage.mjs` — passed.
- `cd contracts && /Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --test --test-name-pattern='aggregate comparison|Paymob' scripts/validate-phase-integration.test.mjs` — passed: 2 tests.
- `cd contracts && /Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node scripts/validate-phase-integration.mjs` — passed.
- `cd contracts && PATH=/Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH npm run lint:openapi` — passed for 9 documents; retained the pre-existing health-operation 4XX warning.
- `git diff --check` — passed.
- Runtime used was bundled Node `v24.19.0` (satisfies `>=22`); CI remains pinned to Node 22. The default local Node v20.20.2 was not used.

## Preserved full-suite limitation

`node scripts/validate-contracts.mjs` now passes the phase-integration comparison but remains nonzero exclusively for existing PL-01 accepted-evidence pin drift (Identity, Tender, Contracts, Site, and Payments). Those pins were deliberately not changed by this task. No route/OpenAPI coverage failure remains in that run.

## Remaining contract decisions

The exception registry distinguishes aggregate-only foundation/billing operations from unresolved semantics. Authoritative contract work is required for:

- Site RFI read, RFI submission, and question-attachment upload.
- Contract site-handover signing, including its legal/signature semantics.
- Session logout.
- The parameter-name/target-semantic mismatch on manual-NCR evidence upload/download.
- Design CEO decision routing: runtime uses one parameterized `ceo-{decision}` route while approved Design operations are separate approve/reject paths.

Foundation identity/project reads and subscription/callback operations are already documented in the aggregate but have no selected phase/module source document; they are tracked separately and do not imply missing HTTP semantics.

## State

Local-only, uncommitted checkpoint. No owner acceptance, push, merge, deployment, provider activation, or payment action occurred.

## Independent verification — 2026-10-28

- `cd apps/api && php artisan test tests/Feature/Foundation/ApiRouteOpenApiInventoryTest.php --no-coverage` — passed: 1 test, 1 assertion. The test directly compares the current public route collection with the committed fixture; the vacuous self-comparison was removed.
- `cd contracts && /Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --test scripts/validate-api-route-openapi-coverage.test.mjs` — passed: 5 tests. The new failure-first regression confirms malformed (missing reason) and duplicate exception entries cannot suppress a real gap.
- `cd contracts && /Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node scripts/validate-api-route-openapi-coverage.mjs` — passed.
- `cd contracts && /Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --test --test-name-pattern='aggregate comparison|Paymob' scripts/validate-phase-integration.test.mjs` — passed: 2 tests.
- `cd contracts && PATH=/Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin:$PATH npm run lint:openapi` — passed for 9 public contract documents, retaining the known aggregate-health 4XX warning.
- `git diff --check` — passed. No files under `contracts/coverage/`, the PL-01 schema, or the accepted evidence reconciliation task were changed.
- Parent task-state evidence was read, not rerun: `specs/064-tender-publication-dashboard/tasks.md` records the completed disposable DBngin MySQL run as 427/427 tests and 3,529 assertions. This review did not create, mutate, or reuse a database.
- The parent-captured aggregate `node scripts/validate-contracts.mjs` result remains exit 1 only for the inherited PL-01 accepted-evidence pin findings (Identity, Tender, Contracts, Site, and Payments); it contains no API route/OpenAPI coverage error. Accepted PL-01 pins remain untouched and owner-gated.


## 2026-10-28 aggregate-prefix regression correction

- The current Site contract test initially queried the aggregate document using the standalone phase path, omitting `/api/v1`; the actual aggregate registration already included the prefix. Updated the assertion to validate `/api/v1/contracts/{contractId}/site/contractor-drawings/{drawingId}/evidence`.
- `node --test scripts/validate-site.test.mjs scripts/validate-site-meeting-minutes.test.mjs scripts/validate-site-rfi-openapi.test.mjs` — passed **37/37**; `node scripts/validate-site.mjs` passed; all-nine OpenAPI lint passed with the existing health `4XX` warning. No API path or operation changed.
