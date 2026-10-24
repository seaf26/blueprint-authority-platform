# Controlled Evidence contracts — independent verification

## Status and scope

Independent local verification of candidate `4720601fba5e9a2a951346685a82c3b8554deba7` on `feature/pl-01-controlled-evidence-contracts`, against Seaf's accepted base `597efe1f02816590d3d8af212abd002147079bb8`. The corrections and this record travel in the local verification commit; its full SHA is in the handoff (`git rev-parse HEAD`). Seaf's exact-result acceptance remains pending. The root chat owns the separately authorised publication and hosted CI.

Only the 15 assigned spec019, Controlled Evidence contract, README and narrow registration/pin files differ from the accepted base. Existing semantic schemas/fixtures, source and coverage JSON, `docs/contracts/shared-entity-map.mmd`, CI, dependencies, application code and all public OpenAPI files remain unchanged. No real file, account, provider, browser, notification, payment or production action was used.

## Findings corrected

1. The candidate rejected a registered CAD derivative and allowed a source request lacking an exact version selector. The closed request now binds application file ID, FileVersion ID, registered asset, action, request kind and CAD view. Direct resource and refresh requests run current authority again.
2. Candidate booleans for session, grant completeness and freshness did not consume the accepted helpers. The evaluator now calls accepted session authentication/read derivation, uses the accepted actor, snapshot, v2 grant, role and appointment source facts, and requires one complete grant plus a current exact linked-record action permission. Synthetic Contractor authentication extensions exercise own-contract and rival-contract paths through the accepted authentication predicate.
3. The candidate chose any ready derivative for a source and had no direct asset or requested-view check. Conversion events now bind the full source EvidenceRef, attempt, sequence, view and registered output. Accepted/pending/failed/unsupported and late-attempt selection remain distinct; a PDF fallback must be available for that exact source and separately permitted.
4. The candidate had no explicit exact design link or field-selection guard for shop revisions. Shop responses now carry the authorised exact design FileVersion ID; review viewing and submitted-with-warning remain available while field eligibility derives from the shop decision, design approval, Major-comment and superseded facts. CAD readiness does not change this decision.
5. The accepted coverage pin allowance now requires the two spec019 lines immediately after the existing spec018 registration lines. Moved, duplicated, missing, altered and unrelated changes fail the exact accepted-file reconstruction. Accepted hashes and coverage classifications remain frozen.
6. The proposed coverage table now names actual focused test titles and explicit proof limits; no new assertion is represented as accepted evidence.

The initial candidate was independently reproduced to deny a valid derivative and allow a source request without an exact version. The corrected synthetic cases reject those outcomes.

## Measured checks

Run from `contracts/` with Node 22.23.2 at `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node`. Each command's exit status and TAP summary was checked separately; the master run was not inferred from a later command.

| Command | Measured result |
| --- | --- |
| `node --test scripts/validate-controlled-evidence.test.mjs` | 8/8 focused tests passed; includes mutation loops for all pin fields, five issue kinds, current authority, action separation, malformed selectors, conversion and field use |
| `node --test scripts/validate-pl-01-coverage.test.mjs` | 9/9 passed; exact allowance plus source, assertion, stale-pin and dishonest-coverage regressions |
| `node --test scripts/validate-contracts.test.mjs` | 356/356 passed, 0 failed; accepted base was 347, candidate implementation reported 350 |
| `node scripts/validate-controlled-evidence.mjs` | Passed: synthetic contract valid |
| `node scripts/validate-contracts.mjs` | Passed: aggregate contract validation |
| `env PATH=/nonexistent GIT_DIR=/nonexistent node scripts/validate-pl-01-coverage.mjs` | Passed without Git/history |
| `node scripts/validate-phase-integration.mjs` | Passed; public/internal operation compatibility |
| `node scripts/lint-openapi.mjs` | Passed: nine public documents. One inherited warning: `GET /api/v1/health` has no 4XX response |
| `rg -c 'operationId:' contracts/openapi` | Nine documents and 68 operation IDs across them; OpenAPI files unchanged from the accepted base |
| `git diff --check` | Passed; no whitespace errors |

Here `node` means the explicit Node 22 binary above. The final focused and master TAP reruns used `set -o pipefail` and `tail -n 12` to retain the Node process exit code while printing the TAP summary; each returned exit 0 with the pass/fail totals shown. The installed Redocly CLI also displayed an available-update notice; no dependency was changed.

## Proof boundary and next gate

These tests establish synthetic schema/evaluator decisions, not live storage immutability, cryptographic checksum validation, upload quarantine/recovery, MySQL transactions, API/browser revocation, Autodesk translation, private gateway/cache or persistent-connection invalidation, provider format/residency/cost, notification delivery, legal signature validity, or G0/G7 runtime passage. Revocation blocks later authorised requests but cannot erase bytes already delivered. Company-only evidence, mixed-scope exports, production lifetimes, retention/deletion and provider validation remain explicit follow-ups. The candidate criterion mappings in `coverage-proposal.md` remain proposed until Seaf reviews an exact, separately pinned coverage refresh.
