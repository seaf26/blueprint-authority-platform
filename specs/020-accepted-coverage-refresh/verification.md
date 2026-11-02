# Accepted coverage refresh — implementation and independent verification

## Status

Implementation candidate `0f98c5564192801b087039af42bc7240e06a7e52` on `feature/pl-01-accepted-coverage-refresh` is based on Seaf's accepted evidence revision `085fb04733caabc55e8a9dd9b52336cb5c4a9d98`. A fresh verifier corrected the findings recorded below and reran local checks. The final verifier commit SHA is reported by `git rev-parse HEAD` in the frozen handoff because a commit cannot contain its own hash. Publication, hosted CI and Seaf's exact-result acceptance remain pending.

## Scope

The corrected result changes only the ten assigned coverage, validation, documentation, diagram and spec files. It does not alter the source inventory, accepted semantic contracts/fixtures, application code, public OpenAPI, aggregate registration, dependencies or CI.

Exact changed files: `contracts/coverage/pl-01-coverage.json`, `contracts/schemas/pl-01-coverage.schema.json`, `contracts/scripts/validate-pl-01-coverage.mjs`, `contracts/scripts/validate-pl-01-coverage.test.mjs`, `contracts/README.md`, `docs/contracts/shared-entity-map.mmd`, and the four `specs/020-accepted-coverage-refresh/{spec,plan,tasks,verification}.md` records.

## Results

This implementation-worker table uses paths relative to `contracts/`; `node` denotes Node 22.23.2 at `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node`. Its no-Git command is shorthand: with `PATH=/nonexistent`, an absolute executable is required. The independent gate below records the exact reproducible command.

| Command | Exit | Actual result |
| --- | --- | --- |
| node --test scripts/validate-pl-01-coverage.test.mjs | 0 | 12/12 TAP tests passed. The suite exercises missing/duplicate/orphan IDs, source and decision pins, wrong revisions, stale hashes, fabricated schema/fixture/assertion locators, unsupported promotions, dishonest completion, diagram drift, modified baseline evidence, unreviewed recipient mapping and residual-next-task exceptions. |
| env PATH=/nonexistent GIT_DIR=/nonexistent node scripts/validate-pl-01-coverage.mjs | 0 | Source-pinned coverage inventory valid without Git/history availability. |
| node --test scripts/validate-contracts.test.mjs | 0 | 359/359 TAP tests passed, 0 failed, in 111481.994 ms. One retained test session was used because the suite exceeds a 30-second tool yield. |
| node scripts/validate-contracts.mjs | 0 | Aggregate contract validation passed. |
| node scripts/validate-phase-integration.mjs | 0 | Tender source handoff, synthetic downstream links and public/internal boundary passed. |
| node scripts/lint-openapi.mjs | 0 | Nine public documents passed. The inherited health GET operation lacks a 4XX response warning; no OpenAPI file changed. |
| git diff --check | 0 | No whitespace errors. |

The exact source-index diff against 085fb04733caabc55e8a9dd9b52336cb5c4a9d98 is empty. The public OpenAPI inventory remains nine documents and 68 operation IDs.

## Measured pins and coverage

- The original eleven evidence objects retain catalog digest c6b7901555a45f34a17b5fce7e4d216e56b94151896055445366fe4920fd1878 and their ae7ca8b0d50caa19304743dfd807226c6bd4c5e7 accepted revision.
- The implementation candidate pinned EV-CONTROLLED to accepted revision 085fb04733caabc55e8a9dd9b52336cb5c4a9d98, its fixture-schema/fixture/test/spec019 verification hashes, and 18 one-criterion assertions. The independent correction adds the accepted core-schema pin below.
- Derived counts are 66 partial, 364 missing, four unresolved, two outside PL-01 scope and zero verified criteria. The source inventory remains 105 stories, 436 criteria, 26 decisions, 75 tasks and 10 gates.
- The only next-task exceptions are BA-C07#2/#3/#5 to PL-05, BA-C07#4 to PL-04, BA-D19#1 to PL-15, BA-D19#2/#3 to D-07, BA-M14#1 to PL-05, and BA-M14#2/#4 to M-06. The validator rejects any other exception.

## Remaining limits

This result is still a proposed coverage refresh. It does not establish owner acceptance, full PL-01 acceptance, live storage/uploads, browser/private-gateway/cache revocation, Autodesk behavior, SQL transactions, signatures, G0/G7, provider delivery or runtime story completion. Authorised publication and exact-commit hosted CI remain required before Seaf can accept the result.

## Fresh independent review and corrections

1. The schema permitted unrelated `specs/019-*/verification.md` paths. It now permits only the exact spec019 Controlled Evidence verification path alongside the inherited specs014–016 pattern.
2. `EV-CONTROLLED` pinned the fixture schema but omitted the core Controlled Evidence schema referenced by it. The record and validator now pin the accepted core path, ID and SHA-256, including without Git history.
3. The coverage pin omitted criterion `reason` text and the manifest proof boundary, allowing contradictory runtime or owner-completion claims to pass. Both are now included in the reviewed digest, with mutation regressions.
4. Ten downstream next-task exceptions still described PL-01 as the next task. All 18 affected gaps now state the actual residual after synthetic proof. The validator rejects contradictory next-work prose, while source-assigned links and proposed criterion authority remain intact.
5. BA-M14#4 claimed available PDF fallback for an unsupported shop conversion. The accepted test establishes that fallback for a failed conversion and tests unsupported only with no PDF. Its claim, row reason and residual gap now reflect the tested case.
6. The diagram now depicts linked-record action permission as a separate supplied input alongside session, grant, appointment, linked business record, exact FileVersion and registered asset inputs. Its shop-to-Design EvidenceRef starts at the shop FileVersion, as in the accepted schema.

## Independent local gates

Each command ran from `contracts/` with the absolute installed Node 22.23.2 path below. Each exit was observed separately; the master test used one retained session through completion.

| Exact command | Exit | Observed result |
| --- | ---: | --- |
| `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node --test scripts/validate-pl-01-coverage.test.mjs` | 0 | TAP 12 passed, 0 failed. |
| `env PATH=/nonexistent GIT_DIR=/nonexistent /opt/homebrew/Cellar/node@22/22.23.2_1/bin/node scripts/validate-pl-01-coverage.mjs` | 0 | Source-pinned coverage validated without Git availability. |
| `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node --test scripts/validate-contracts.test.mjs` | 0 | TAP 359 passed, 0 failed, 0 skipped; 116638.291625 ms. |
| `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node scripts/validate-contracts.mjs` | 0 | Aggregate contract validation passed. |
| `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node scripts/validate-phase-integration.mjs` | 0 | Tender handoff, synthetic downstream links and public/internal boundary passed. |
| `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node scripts/lint-openapi.mjs` | 0 | Nine public documents passed; inherited health GET missing-4XX warning remains. |

The accepted fixture schema, core schema, fixture, test and spec019 verification hashes were compared with both the working files and `git show 085fb04733caabc55e8a9dd9b52336cb5c4a9d98:<path>`; all five matched (exit 0). A separate Node assertion compared the baseline and current evidence catalogs, decision mappings and source task links, confirmed exactly 18 changed criterion rows and 18 changed gaps, and retained all three `EV-RECOVERY` locators plus its BA-C04#2 gap reference (exit 0). The source-index and public-OpenAPI diffs against the accepted base are empty. `rg` counted nine OpenAPI YAML documents and 68 operation IDs.

From the repository root, `git diff --check 085fb04733caabc55e8a9dd9b52336cb5c4a9d98` exited 0 after the final documentation edits. `git diff --name-only` against that base listed exactly the ten assigned files above.

## Corrected pins, counts and limits

- The original eleven evidence objects remain deep-equal to the accepted base, with unchanged digest `c6b7901555a45f34a17b5fce7e4d216e56b94151896055445366fe4920fd1878` and revision `ae7ca8b0d50caa19304743dfd807226c6bd4c5e7`. The added record is separately pinned to `085fb04733caabc55e8a9dd9b52336cb5c4a9d98` with 18 exact criterion assertions. For mixed BA-C07#2/#3 rows, the singular criterion-level revision remains the legacy baseline marker; each evidence object's revision is the operative pin.
- The core schema SHA-256 is `13d600bacd29b4088a59097f96859fee82598d0c729dc13963e31d59eb8d3159`. Reviewed catalog, coverage, gap and diagram digests are respectively `71a6cb2588287974677f455fe9f896f1fd639162a451903eb69b58d2ffcc5366`, `a2d1b34324f7afe4fe51d16dce76d8e61852b799eb0779c171e44e74967bc2ec`, `7f5651ec8be87c729c1550ed7dae57fd10371d01eb4c451d0c79f03400f63fac` and `5b53402f5e3242cb9541d7dd25f7beee9f2636a03a38963763b8570d0949178e`.
- Derived counts are **66 partial, 364 missing, four unresolved, two outside PL-01 scope and zero verified** across the unchanged 105 stories, 436 criteria, 26 decisions, 75 tasks and 10 gates. Sixteen previously missing rows gained bounded proof and two already partial rows gained another reference. All 18 mappings remain proposed; runtime and owner acceptance remain not assessed.
- The only next-task exceptions remain BA-C07#2/#3/#5→PL-05, BA-C07#4→PL-04, BA-D19#1→PL-15, BA-D19#2/#3→D-07, BA-M14#1→PL-05 and BA-M14#2/#4→M-06. Other open PL-01 contract obligations stay with PL-01. DEC-25 remains a decision with source-assigned targets PL-15, D-07, M-06, W-08 and Q-07.
- This proof is synthetic. Live storage, upload acceptance, private gateway/browser/cache revocation, Autodesk execution, SQL transactions, persistent audit or warning logs, signatures, provider delivery, G0/G7, full PL-01 and story completion remain open. Broader accepted recovery/hold proof still awaits criterion mapping. Root owns the authorised push, exact-commit GitHub CI and presentation to Seaf; there is no deployment or main merge.

## Current full-tree regression follow-up — 2026-10-27

The current local review tree was tested after subsequent Site, Tender, Payments and API work. This is a separate result from the accepted 8c8733a snapshot above.

| Exact command | Exit | Observed result |
| --- | ---: | --- |
| `PATH="/opt/homebrew/opt/node@22/bin:$PATH" npm test` (from `contracts/`) | 1 | 405 tests; 403 passed, 2 failed. Both failures are PL-01 accepted-evidence checks; they report 15 stale or mismatched exact pins/assertion/operation locators spanning EV-TENDER, EV-CONTRACTS and EV-SITE. |
| `PATH="/opt/homebrew/opt/node@22/bin:$PATH" node --test scripts/validate-phase-integration.test.mjs` | 0 | 11/11 integration tests passed. |
| `PATH="/opt/homebrew/opt/node@22/bin:$PATH" node --test scripts/validate-pl-01-coverage.test.mjs scripts/validate-controlled-evidence.test.mjs` | 1 | 20 tests; 18 passed, 2 failed. Both failures reproduce the same 15 findings above. |

The stale-pin failures were not “fixed” by editing accepted baseline evidence. A refreshed evidence map requires a reviewed exact baseline and new reproducible assertions. The other 403 contract tests passed in the aggregate run; this does not mean the full product or all requirement criteria are complete. `git diff --check` passed after recording this follow-up.

## Current local rerun — 2026-10-28

- `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm test` ran **409 tests: 407 passed, 2 failed**. The only failures were the two PL-01 accepted-evidence tests. `validate-pl-01-coverage.test.mjs` plus `validate-controlled-evidence.test.mjs` ran 20 tests, **18 passed / 2 failed**, and enumerated 20 stale or mismatched assertions, file/schema/fixture pins, or operation locators across EV-TENDER, EV-CONTRACTS, EV-SITE, and EV-PAYMENTS.
- Tender and Payments aggregate OpenAPI path-registration gaps found during local integration work were corrected in the API document, and `validate-phase-integration.mjs` now passes. This did not alter any accepted evidence pins.
- Do not refresh the pins until the owner reviews and establishes the exact new acceptance baseline.

## Owner-approved full evidence refresh — 2026-11-01

Seaf approved refreshing the remaining PL-01 legacy evidence against the pushed current tree at `d450b14b4294a822b3c4404dd0a2be9ccf6a0218`. The refresh used existing contract sources only. It did not alter product behavior or production data.

- Re-pinned all eleven legacy evidence records to the current baseline: 33 schema/fixture/test-file fingerprints, 54 exact test assertion fingerprints, and 13 OpenAPI operation locators. Updated the changed Tender test title and the Site operation ID to the values present in source.
- Left `EV-CONTROLLED` and its independent revision unchanged. Source index, decision mappings, requirement dispositions and ownership, coverage and gaps, diagrams, and proof boundaries remain unchanged.
- The reconciliation report now contains 35/35 `unchanged` entries. `node scripts/validate-pl-01-coverage.mjs` exits 0; `npm run validate` passes; focused PL-01 tests pass **13/13**; `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm test` passes **450/450**.
- Future evidence drift remains fail-closed: unrecognized stale evidence diagnostics are errors. The refresh records only synthetic contract artifacts and does not prove runtime, product, or owner acceptance.

## EV-SITE accepted-reference refresh — 2026-11-02

The owner requested a review and refresh of the four stale EV-SITE references against merged revision `92ef48e609e298ef37657be981390db49913af07`. Before editing, the reconciliation report showed exactly four changed entries: the EV-SITE test-file hash and the Site OpenAPI document hash referenced by `BA-E06#1`, `BA-E06#3`, and `BA-E07#1`. The referenced `recordGradeOutcome` operation and the three exact test assertion blocks remain present and unchanged. The EV-SITE fixture, schema, all assertion hashes, and every non-EV-SITE entry were unchanged.

The manifest now pins the current Site test-file SHA-256 `8a683d36e0a240b0818edc0af1b0f5d029b2889fa8677d5992ff104e2178c5d3` and current Site OpenAPI SHA-256 `5885e4f0530926892e3422bfa083207f581df9d7cdbd9b64930b012e3875b6da` for those three operations. The validator's self-pinned legacy-evidence and full-catalog digests were updated to `04be9daa27bf786fc98d21b1d709ae971ecc9cedcdc3ac005a191783de7a71ae` and `9e5dc9ae11b82130ca923d7885afe5a6592c7b02271f215e32f24d62b9d19cc6`. The existing evidence revision marker remains `d450b14b4294a822b3c4404dd0a2be9ccf6a0218`; the independent `EV-CONTROLLED` pin is unchanged.

| Exact command (from `contracts/`, with Node 22.23.2 first on `PATH`) | Result |
| --- | --- |
| `node scripts/reconcile-pl-01-evidence.mjs` | Exit 0; 35/35 entries `unchanged`. |
| `node --test scripts/reconcile-pl-01-evidence.test.mjs scripts/validate-pl-01-coverage.test.mjs` | Exit 0; 17 passed, 0 failed. |
| `node scripts/validate-pl-01-coverage.mjs` | Exit 0; PL-01 source-pinned coverage inventory valid. |
| `npm test` | Exit 0; 450 passed, 0 failed. |
| `npm run validate` | Exit 0; aggregate contract validation passed. |
| `node scripts/validate-phase-integration.mjs` | Exit 0; phase integration fixture passed. |
| `npm run lint:openapi` | Exit 0; all nine public documents passed with existing health-response and unused Tender component warnings. |
| `git diff --check` | Exit 0. |

Only the four requested EV-SITE artifact references and the two derived validator digests changed in the evidence catalog/validator. Existing requirement status, proof boundaries, source-index snapshot, non-Site evidence, fixture, and test assertion hashes remain unchanged. Synthetic contract evidence only; runtime behavior and overall PL-01 completion remain unverified.
