# PL-01 accepted-evidence reconciliation — independent verification

**Date:** 2026-10-27\
**Revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690`\
**Branch:** `feature/dashboard-login-action-gates`\
**Runtime:** Node `v22.23.2` at `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node`

## Scope

Independent review covered the reconciliation command, its focused tests, repeatable real-report output, protected accepted-input hashes, the existing PL-01 validator, representative Tender/Contracts/Site locators, error handling, and the report's owner-decision boundary. No accepted evidence, pin, manifest, schema, or source-index file was edited.

## Confirmed safety finding and repair

The initial independent probe found that a manifest-relative artifact path could pass through an in-repository symlink to a file outside the repository. The command followed that target and exited `0`, which did not meet FR-006's unsafe-path rejection requirement.

The reconciliation path resolver now canonicalizes the repository root and nearest existing artifact ancestor, rejects paths resolving outside that root, and rejects Windows-style absolute paths. A new real-CLI regression test creates an in-repository symlink to an external fixture and requires exit `1` with an actionable diagnostic.

- Red evidence: the new test initially failed because the command returned `0`.
- Green evidence: `node --test contracts/scripts/reconcile-pl-01-evidence.test.mjs` on Node `v22.23.2` reported `4` passing tests and `0` failures.
- The existing traversal, malformed-input, missing-operation, deterministic-output, and protected-input tests also remained green.

## Direct checks

| Command | Result |
| --- | --- |
| `node --test contracts/scripts/reconcile-pl-01-evidence.test.mjs` | Exit `0`; `4` tests passed on Node `v22.23.2`. |
| `node --check contracts/scripts/reconcile-pl-01-evidence.mjs` | Exit `0`. |
| `node contracts/scripts/reconcile-pl-01-evidence.mjs` twice | Both exits `0`; stdout files were byte-identical. |
| SHA-256 before/after the real command for all protected inputs | Byte-identical. |
| `node contracts/scripts/validate-pl-01-coverage.mjs` | Exit `1` with the same `13` authoritative findings. |

The final real report has `35` entries: `22` unchanged, `10` changed, and `3` missing. It remains explicitly advisory, and every entry has `owner-review-required` with only `retain-prior-proof`, `propose-current-evidence-for-owner-review`, and `record-new-gap` as choices.

## Protected input fingerprints

| Input | SHA-256 before/after |
| --- | --- |
| `contracts/coverage/pl-01-source-index.json` | `316dc2f3731837d78a37b9ee71ab6409fac04179c1c5cec1b7e486ff0786cd7c` |
| `contracts/coverage/pl-01-coverage.json` | `77f1a29cca21a5c1fb17b2983ce82845f28a7a9667dc64829873e456d30d2e64` |
| `contracts/schemas/pl-01-coverage.schema.json` | `562cddb872704d39d92ea87185103f3c0e626fdf9c13083228ce711b2e3abb14` |

## Representative locator review

| Evidence / criterion | Manifest and report locator | Current source result |
| --- | --- | --- |
| `EV-TENDER` / `BA-T09#1` | `POST /api/v1/tenders/{tenderId}/commands:submit-sealed-bid` → `submitSealedTenderBid` | Located in `contracts/openapi/phases/tender.yaml`; report correctly marks the stale whole API file as `changed`. |
| `EV-CONTRACTS` / `BA-M12#1` | `POST /api/v1/contracts/{contractId}/commands/activate-site` → `activateContractSiteAfterHandover` | Located in `contracts/openapi/phases/contracts-phase.yaml`; report correctly marks the stale whole API file as `changed`. |
| `EV-SITE` / `BA-E06#1` | `POST /site/inspection-requests/{inspectionRequestId}/grades` → `recordInspectionGrade` | Route exists in `contracts/openapi/phases/site.yaml`, but the pinned operation ID is absent; report correctly marks it `missing`. |

The corresponding exact test-title locators for these three criteria were found in the accepted manifest and current test files; each was reported `unchanged`.

## Validator continuity

The authoritative validator still reports exactly these `13` findings, without suppression or reinterpretation: Tender test-file/fixture plus `BA-T09#1`, `BA-T09#3`, and `BA-T09#4`; Contracts `BA-M12#1`, `BA-M12#2`, and `BA-M12#4`; and Site test-file/fixture plus `BA-E06#1`, `BA-E06#3`, and `BA-E07#1`.

## Limits and decision boundary

- A broader existing contracts test invocation was stopped after its `validate-contracts.test.mjs` process remained active for more than one minute without producing a result. It is outside this reconciliation command's focused gate and is not represented as a passing check.
- No owner evidence choice, story completion, criterion acceptance, fingerprint refresh, or PL-01 gate clearance is implied by this verification record. Owner review remains required for every report entry.
