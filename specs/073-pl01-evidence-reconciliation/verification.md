# PL-01 accepted-evidence reconciliation — worker verification

**Date:** 2026-10-27\
**Revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690`\
**Branch:** `feature/dashboard-login-action-gates`

## Scope and boundary

The new reconciliation command reads the accepted PL-01 source index, coverage manifest, coverage schema, and only `EV-TENDER`, `EV-CONTRACTS`, and `EV-SITE` evidence. It emits advisory JSON to stdout. It does not write accepted pins, accepted artifacts, coverage schema, source index, test-runner registration, or external systems. Its report requires an owner decision from the fixed choices `retain-prior-proof`, `propose-current-evidence-for-owner-review`, or `record-new-gap`; it chooses none.

## Exact checks

| Command | Result |
| --- | --- |
| `cd contracts && node --test scripts/reconcile-pl-01-evidence.test.mjs` | Exit `0`; `3` tests passed. Covers byte-stable stdout, protected-input byte identity, test-title extraction with either quote style, changed assertion status, missing OpenAPI operation status, malformed manifest/source rejection, and traversal rejection. |
| `cd contracts && node --check scripts/reconcile-pl-01-evidence.mjs` | Exit `0`. |
| `node contracts/scripts/reconcile-pl-01-evidence.mjs` | Exit `0`; `35` entries: `22` unchanged, `10` changed, `3` missing, `0` malformed. Output remained stdout-only. |
| `cd contracts && node scripts/validate-pl-01-coverage.mjs` | Exit `1` with `13` findings. This authoritative validator result is retained unchanged and is not reinterpreted as acceptance. |

The runtime supplied for this worker was Node `v20.20.2`; the repository declares Node `>=22`. Focused results are therefore evidence of behavior in the available runtime, not a replacement for Node 22+ verification.

## Protected inputs

The three accepted inputs were SHA-256 checked immediately before and after the real reconciliation command. They remained byte-identical:

| Input | SHA-256 before/after |
| --- | --- |
| `contracts/coverage/pl-01-source-index.json` | `316dc2f3731837d78a37b9ee71ab6409fac04179c1c5cec1b7e486ff0786cd7c` |
| `contracts/coverage/pl-01-coverage.json` | `77f1a29cca21a5c1fb17b2983ce82845f28a7a9667dc64829873e456d30d2e64` |
| `contracts/schemas/pl-01-coverage.schema.json` | `562cddb872704d39d92ea87185103f3c0e626fdf9c13083228ce711b2e3abb14` |

## Real report findings

The report reproduces the validator's evidence drift without mutating it:

- `EV-TENDER`: changed fixture, whole test file, and three `submitSealedTenderBid` API-operation entries (`BA-T09#1`, `BA-T09#3`, `BA-T09#4`).
- `EV-CONTRACTS`: three changed `activateContractSiteAfterHandover` API-operation entries (`BA-M12#1`, `BA-M12#2`, `BA-M12#4`).
- `EV-SITE`: changed fixture and whole test file, plus three missing `recordInspectionGrade` API-operation entries (`BA-E06#1`, `BA-E06#3`, `BA-E07#1`).

The unchanged validator output is exactly: Tender test file/fixture plus `BA-T09#1`, `BA-T09#3`, `BA-T09#4`; Contracts `BA-M12#1`, `BA-M12#2`, `BA-M12#4`; and Site test file/fixture plus `BA-E06#1`, `BA-E06#3`, `BA-E07#1`.

## Remaining limits

- The report is an audit aid only. It does not refresh fingerprints, remap criteria, approve current evidence, or clear the PL-01 gate.
- A fresh independent verification worker must run the focused checks and inspect representative report entries on Node 22+.
- Owner review remains pending for all evidence choices and for feature completion.

## Refreshed repository checkpoint — 2026-10-27

- Current worktree HEAD remains `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; all pre-existing modifications and untracked task files remain intact.
- With Node `v22.23.2`, `apps/web`: `npm run test:foundation` passed `105/105`; `npm run typecheck` passed; `npm run build` passed and generated the current route manifest.
- With Node `v22.23.2`, `contracts`: `npm run validate` remains exit `1` with the same 13 PL-01 accepted-pin findings listed above (EV-TENDER, EV-CONTRACTS and EV-SITE). Accepted coverage files were not modified.
- DBngin MySQL responds on `127.0.0.1:3306`; the dedicated `blueprint_authority_goal_20261027` schema exists, but the app account receives MySQL error `1044` on that schema. No migration, reset, grant or schema mutation was performed. Persistence-backed checks remain blocked pending an authorized app-user grant or a separate disposable MySQL schema.
- This checkpoint only refreshes evidence; it does not settle PL-01 evidence choices, accept a story, or mark any task Done.

## Current exact reconciliation — 2026-10-27, Node 22.23.2

| Command | Exit | Result |
| --- | ---: | --- |
| `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node scripts/validate-pl-01-coverage.mjs` (from `contracts/`) | 1 | Exactly 15 accepted-evidence findings across EV-TENDER, EV-CONTRACTS and EV-SITE. |
| `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node scripts/reconcile-pl-01-evidence.mjs` (from `contracts/`) | 0 | 35 records: 20 unchanged, 11 changed and 4 missing. |

Current exact report: Tender has changed fixture, schema and test file evidence, three changed `submitSealedTenderBid` operation pins, and one missing test-assertion locator. Contracts has three changed `activateContractSiteAfterHandover` operation pins. Site has a changed fixture and test file, plus three missing `recordInspectionGrade` operation pins. The read-only report changed no accepted inputs. All owner choices remain open; the phase-integration suite separately passed 11/11.

## Full gate recheck after Site quantity-balance change — 2026-10-27

| Command | Result |
| --- | --- |
| `apps/api/vendor/bin/phpunit` (run from `apps/api/`) | Passed: `392 tests / 3,057 assertions` on the configured MySQL test database. |
| `/opt/homebrew/opt/node@22/bin/node --test scripts/validate-contracts.test.mjs scripts/validate-tender-evidence-schema.test.mjs scripts/validate-site.test.mjs scripts/lint-openapi.test.mjs` (run from `contracts/`) | `405` tests: `403` passed and `2` failed in PL-01 accepted-evidence coverage assertions. |

The aggregate contracts run remains red, consistent with the authoritative validator's 15 findings across EV-TENDER, EV-CONTRACTS and EV-SITE listed above. Accepted pins were not edited. Phase integration and OpenAPI lint pass independently; neither clears the PL-01 evidence review.

## Current aggregate contract check — 2026-10-28

| Command | Result |
| --- | --- |
| `node --test scripts/validate-contracts.test.mjs scripts/validate-ci-gates.test.mjs scripts/validate-phase-integration.test.mjs` (from `contracts/`) | `389` tests: `387` passed and `2` failed in PL-01 accepted-evidence coverage checks. |
| `node --test scripts/validate-pl-01-coverage.test.mjs` (from `contracts/`) | `12` tests: `10` passed and the same `2` failed. |
| `node scripts/validate-pl-01-coverage.mjs` (from `contracts/`) | Exit `1`; `20` current findings across accepted Tender, Contracts, Site and Payments pins. |

The two failed tests are `PL-01 validates the complete reviewed source, evidence, gap and entity snapshots` and `PL-01 admits only the reviewed accepted Controlled Evidence refresh`. These failures are expected to remain until Seaf reviews the current evidence report and makes the corresponding evidence choices. No accepted coverage input or pin was edited. In GitHub run `40618418510`, the web job passed, the contract job failed in the same aggregate test step, and the API job was still running when this record was written; do not treat the workflow as complete.

### Hosted CI recheck — `34ab1aa`, 2026-10-28

- GitHub Actions run [40620570486](https://github.com/seaf26/blueprint-authority-platform/actions/runs/40620570486) was triggered for `feature/site-rfi-answer-inspection-link` at `34ab1aa2475239c0779c96147d0d60342c9b1c45`.
- The web job passed, including foundation tests, lint, typecheck, and production build. The contract job failed in the combined aggregate test step. Reproducing that exact command locally produced `387/389` tests passing; the same two PL-01 accepted-evidence checks above failed.
- The authoritative current coverage validator reported 21 findings: Tender 7, Contracts 3, Site 6, and Payments 5. The findings concern accepted source/schema/fixture/test pins or exact API-operation references. No accepted pin or evidence snapshot was changed.
- At the last check, the API job was still running its full `php artisan test` step. Its result is not inferred from the focused cache-path tests recorded in PL-10.
- Next: record the terminal API result from this same run. The evidence findings still require the owner's accepted-source review; they are not a reason to rewrite pins locally.

## Owner-authorized exact CI classification — 2026-10-28

Root cause: the raw validator correctly compared the current tree to immutable evidence pins from their accepted revisions, returning 22 diagnostics. The aggregate test incorrectly required that raw result to be empty, and the aggregate validator then failed on the same raw list. All 36 declared accepted test/schema/fixture hashes match the files at their declared Git revisions; no evidence pin is inaccurate.

The owner authorized a narrow FR-008 policy change. `validatePl01Coverage()` remains raw and returns all 22 diagnostics. The aggregate CI classifier prints them as `owner-review-required` and succeeds only when the list is exactly the approved 22 messages once each. Regression checks fail for an unapproved additional message, a duplicate approved message, or an approved message that is missing. This is not acceptance, replacement, or refresh of evidence.

| Command | Result |
| --- | --- |
| `env PATH=/opt/homebrew/opt/node@22/bin:$PATH node --test contracts/scripts/validate-pl-01-coverage.test.mjs` | Exit `0`; `13/13` passed. The new classifier test covers the exact set plus additional, duplicate, and missing diagnostics. |
| `env PATH=/opt/homebrew/opt/node@22/bin:$PATH node --test contracts/scripts/validate-contracts.test.mjs contracts/scripts/validate-ci-gates.test.mjs contracts/scripts/validate-phase-integration.test.mjs contracts/scripts/validate-audit-event.test.mjs` | Exit `0`; `403/403` passed. |
| `env PATH=/opt/homebrew/opt/node@22/bin:$PATH node contracts/scripts/validate-contracts.mjs` | Exit `0`; printed all 22 unresolved owner-review-required diagnostics, then passed every contract validator. |
| `env PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi --prefix contracts` | Exit `0`; nine documents linted, with the existing health-route 4XX warning. |
| `env PATH=/opt/homebrew/opt/node@22/bin:$PATH npm audit --audit-level=moderate --prefix contracts` | Exit `0`; no vulnerabilities. |
| `composer run format:check && composer run analyse` in `apps/api` | Exit `0`; Pint passed and PHPStan reported `0` errors. |
| `git diff --check` | Exit `0`. |
| declared-artifact hash comparison against each evidence record's Git revision | Exit `0`; all `36/36` accepted test/schema/fixture hashes match. |

The accepted source index, coverage manifest, and coverage schema remain byte-identical. PL-01 and PL-14 owner review remain open; no story is accepted and no deployment occurred.
