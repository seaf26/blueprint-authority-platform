# Verification

## Local database-free checkpoint — review pending

- **Starting / ending revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; no commit, push, merge, deployment, provider activation, browser action, or MySQL mutation occurred.
- **Scope:** created one pure `SiteCommittedEventEnvelope` helper, then used it only from existing Site inspection submission outbox construction. It pins `workflow.transition.committed`, schema version `2`, payload kind `workflow-transition`, and producer `site-contract` / `1.0.0` without changing submission transition, result, or evidence fields.

## TDD evidence

1. **RED**

   ```sh
   ./vendor/bin/phpunit tests/Unit/Site/SiteCommittedEventEnvelopeTest.php
   ```

   Failed as intended: `Class "App\\Modules\\Site\\Events\\SiteCommittedEventEnvelope" not found` (`1` test, `0` assertions).

2. **GREEN**

   ```sh
   ./vendor/bin/phpunit tests/Unit/Site/SiteCommittedEventEnvelopeTest.php
   ```

   Passed: `1` test, `4` assertions. The test proves the pinned producer/type/version fields and preserves submission result/evidence payload fields.

## Checks

| Command | Result |
| --- | --- |
| `./vendor/bin/phpunit tests/Unit/Site/SiteCommittedEventEnvelopeTest.php` | Passed: `1` test / `4` assertions. |
| `php -l app/Modules/Site/Events/SiteCommittedEventEnvelope.php` and the reviewed Site services | Passed: no syntax errors. |
| `PATH=/opt/homebrew/Cellar/node@22/22.23.2_1/bin:$PATH node --test scripts/validate-site-runtime-envelope.test.mjs` | Passed: representative submission event validates against composed `SiteCommittedEvent`. |
| `PATH=/opt/homebrew/Cellar/node@22/22.23.2_1/bin:$PATH node --test scripts/validate-site.test.mjs` | Passed: `32` tests. |
| `PATH=/opt/homebrew/Cellar/node@22/22.23.2_1/bin:$PATH node scripts/validate-site.mjs` | Passed. |
| `./vendor/bin/pint --test` on the helper, reviewed services, and unit test | Passed. |
| `./vendor/bin/phpstan analyse` on the helper and reviewed services | Passed: `0` errors. |
| `git diff --check` | Passed. |

## Remaining limitation

The shared MySQL test schema remains incomplete, and Docker is unavailable. No reset, repair, or database-backed rerun was attempted. The builder's pure behavior and representative submission schema conformance are verified, but a clean isolated MySQL run must still confirm the persisted submission outbox row end-to-end before owner acceptance. Grade C/D producer alignment additionally needs an approved payload mapping. No web source changed, so no web test was required for this slice. Seaf review remains pending; no story is Done.

## Independent verification — 2026-10-27 (review pending)

- **Starting / ending revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; HEAD was unchanged. No commit, push, merge, deployment, provider change, browser action, MySQL mutation, schema repair, reset, or service start occurred.
- **Reviewed implementation:** `SiteCommittedEventEnvelope` overwrites event type, schema version, and producer with the approved committed-event pins, and prepends the required `workflow-transition` kind without discarding the existing payload map. Submission uses the helper and retains its prior source/result/evidence construction inside its existing `DB::transaction`; Grade C/D retain their original events pending an approved payload mapping.
- **Claim assessment:** `ClaimSiteInspection` already emits the exact canonical producer and a schema-valid claim payload. Replacing its manual literal with the helper would be a consistency-only refactor, not a demonstrated correctness fix; it was intentionally left unchanged so the preceding claim slice remains behaviorally untouched.
- **Independent blocker:** the accepted `SiteCommittedEvent` inherits an event-envelope payload with `additionalProperties: false`. The current Grade C payload preserves `recordRef` and `correctionIrRef`; Grade D preserves `recordRef` and `linkedNcrRef`. A direct Node 22/AJV probe based on valid Site fixture events rejects both payloads exclusively for those additional fields. Removing them would violate this slice's explicit payload-preservation requirement, while widening the shared envelope or Site contract is outside this slice and requires an approved contract decision. The new helper neither causes nor corrects this pre-existing contract/runtime mismatch.

| Command | Independent result |
| --- | --- |
| `./vendor/bin/phpunit tests/Unit/Site/SiteCommittedEventEnvelopeTest.php` | Passed: `1` test, `4` assertions. |
| `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-site.test.mjs` | Passed under Node `v22.23.2`: `32` tests. |
| `/opt/homebrew/opt/node@22/bin/node scripts/validate-site.mjs` | Passed under Node `v22.23.2`. |
| Node 22/AJV composed-schema probe for the Grade C/D preserved payload extensions | Confirmed the contract blocker: both shapes are rejected for additional properties. |
| `php -l` for the envelope, three core emitters, Claim, and unit test | Passed: no syntax errors. |
| `./vendor/bin/pint --test` for the reviewed PHP files | Passed. |
| `./vendor/bin/phpstan analyse --memory-limit=1G --no-progress` for the envelope and four Site services | Passed: `0` errors. |

**Superseding scope correction:** the direct Node 22/AJV composed-schema regression validates the representative submission envelope. Grade C/D were reverted from the helper before final verification; their producer literals and payload fields are unchanged from the pre-slice state. No MySQL persisted-outbox integration was possible or attempted. Seaf review remains pending; this task is not Done.

## Final independent verification — narrowed submission-only scope (2026-10-27)

- **Ending revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; HEAD remained unchanged. No commit, reset, MySQL action, service start, deployment, provider change, or browser action occurred.
- **Result:** no further corrective edit was needed. `SubmitSiteInspection` is the sole current user of `SiteCommittedEventEnvelope`; its transition, result, evidence, transaction, audit, idempotency, and outbox construction remain intact. The helper pins the exact Site committed-event type, version, producer, and payload kind while preserving the submission payload.
- **Non-regressions:** Grade C and Grade D use their restored direct event construction, retain their producer literals and `recordRef`/`correctionIrRef`/`linkedNcrRef` payload fields, and do not import the helper. `ClaimSiteInspection` remains unchanged. `contracts/schemas/event-envelope-v2.schema.json` has no local diff from the starting revision; the only Site-schema changes in the worktree are the preceding claim command/transition additions.

| Command | Final independent result |
| --- | --- |
| `./vendor/bin/phpunit tests/Unit/Site/SiteCommittedEventEnvelopeTest.php` | Passed: `1` test, `4` assertions. |
| `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-site-runtime-envelope.test.mjs` | Passed: representative submission event validates against composed `SiteCommittedEvent`. |
| `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-site.test.mjs` | Passed: `32` tests. |
| `/opt/homebrew/opt/node@22/bin/node scripts/validate-site.mjs` | Passed. |
| PHP syntax, scoped `./vendor/bin/pint --test`, and scoped `./vendor/bin/phpstan analyse --memory-limit=1G --no-progress` | Passed; PHPStan reported `0` errors. |
| tracked and focused untracked `git diff --check` | Passed: no whitespace errors. |

The Grade C/D schema mapping remains deliberately open until an approved envelope mapping can preserve their required payload links. A clean isolated MySQL run remains required to verify the persisted submission outbox row. Seaf review remains pending; this task is not Done.

## Isolated MySQL follow-up — 2026-10-28 (local, owner review open)

- The earlier no-service limitation is superseded: DBngin MySQL was available. A dedicated disposable database, `blueprint_authority_site_event_verify_20261028`, was used; no shared or production schema was reset.
- The full `ExecutionAppointmentLookupTest.php` passed **70 tests / 906 assertions**. The linked-RFI IR case confirms the stored outbox producer is `site-contract` `1.0.0`, while the answer relationship remains on the immutable IR source and audit.
- A composed-schema regression caught that the Site-specific answer field violated `event-envelope/v2`'s closed workflow payload. The field was removed from the outbox; the exact relation remains available through the authorized IR read projection. The contract test now accepts the pinned payload and rejects unlisted fields.
- Node 22 Site runtime-envelope and Site contract tests passed **35/35**; `node scripts/validate-site.mjs` passed. Scoped PHPStan (0 errors), Pint, the 22 focused web route/component tests, Next typecheck/build, changed-file Biome, and `git diff --check` passed.
- The aggregate Contracts suite completed **409/411**; its two PL-01 accepted-evidence inventory failures remain unchanged. The temporary MySQL database was dropped and verified absent. Grade C/D payload mapping and Site owner acceptance remain open; this task is not Done.
