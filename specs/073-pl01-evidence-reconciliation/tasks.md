# Tasks: PL-01 Accepted Evidence Reconciliation

## Worker checkpoint — 2026-10-27

- **Task ID:** 073 PL-01 accepted-evidence reconciliation.
- **Owned files:** `contracts/scripts/reconcile-pl-01-evidence.mjs`, `contracts/scripts/reconcile-pl-01-evidence.test.mjs`, and this feature's verification records only.
- **Required contracts:** `spec.md`, `plan.md`, `contracts/coverage/pl-01-source-index.json`, `contracts/coverage/pl-01-coverage.json`, `contracts/schemas/pl-01-coverage.schema.json`, and the existing `validate-pl-01-coverage.mjs` validator.
- **Current revision/environment:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; the worktree already contains unrelated tracked and untracked changes, which remain preserved.
- **Checks:** focused reconciliation tests, syntax check, a real read-only report, protected-input fingerprints, and the authoritative PL-01 validator. See `verification.md` for exact commands/results.
- **Next dependency:** fresh independent verification on Node 22+ and owner review of every report finding. The report makes no evidence decision.

## Implementation

- [x] T001 Add a safe, read-only reconciliation engine for EV-TENDER, EV-CONTRACTS, and EV-SITE, deriving artifact and locator status from the accepted manifest and current files.
- [x] T002 Add deterministic review-report output with accepted/current hashes, exact locators, neutral owner choices, and explicit non-acceptance boundary.
- [x] T003 Add focused tests for deterministic output, correct route/method/operationId and test-title extraction, changed and missing locators, malformed data, traversal rejection, and no writes to accepted pins.
- [x] T004 Run focused tests and the existing PL-01 validator; record their distinct results without changing accepted artifacts. The focused test command passed `3/3`; the existing PL-01 validator remains exit `1` with 13 unchanged accepted-evidence findings.

## Independent Verification

- [x] V001 Independently ran the focused tests on Node `v22.23.2` (`4/4` passed) and inspected representative Tender, Contracts, and Site locators against the manifest and OpenAPI sources.
- [x] V002 Confirmed byte-identical real-report reruns, fail-closed malformed/traversal/symlink behavior, and byte-identical protected inputs; the authoritative validator remains the same 13 findings.
- [x] V003 Recorded the independent verification limits and preserved every owner evidence choice as pending in `independent-verification.md`.

## Completion

- [ ] Independent verification passed, but owner review remains pending; no evidence choice, PL-01 gate clearance, or story completion is implied by this report.

## Current cumulative validation — 2026-10-27

- Full repository contracts CI command `node --test contracts/scripts/validate-contracts.test.mjs contracts/scripts/validate-ci-gates.test.mjs contracts/scripts/validate-phase-integration.test.mjs` completed with `383` tests: `381` passed and `2` PL-01 coverage assertions failed because the accepted evidence validator returned `15` drift findings.
- `node contracts/scripts/validate-contracts.mjs` independently returned those 15 current findings across EV-TENDER, EV-CONTRACTS and EV-SITE. The accepted source index, coverage manifest and schema were not rewritten.
- Exact failing tests: “PL-01 validates the complete reviewed source, evidence, gap and entity snapshots” and “PL-01 admits only the reviewed accepted Controlled Evidence refresh.” The remaining integration and CI-gate tests passed.
- This is current workspace evidence, not an owner decision. Preserve the approved evidence pins pending owner review.

## Rechecked current tree — 2026-10-27, Node 22.23.2

- The authoritative coverage validator exits 1 with 15 findings. The accepted source index, coverage manifest and schema remain unchanged.
- The read-only reconciler emits 35 exact records: 20 unchanged, 11 changed, and 4 missing. It reports changed Tender schema/fixture/test files and sealed-bid operations, the Site fixture/test file and missing Grade API operation, and changed Contracts site-activation operations.
- The phase-integration tests pass 11/11; these cover joined phase contracts, not whether old criterion pins may be replaced.
- No acceptance choice is inferred. This is the current review report for the end-of-goal evidence review.

## Full gate recheck after Site quantity-balance change — 2026-10-27

- `apps/api`: full PHPUnit suite passed against the configured MySQL test database: `392 tests / 3,057 assertions`.
- `contracts`: full Node 22 test command completed with `405 tests`; `403` passed and `2` failed in the authoritative PL-01 accepted-evidence coverage assertions. The current reconciliation report still identifies 15 findings across EV-TENDER, EV-CONTRACTS and EV-SITE (11 changed and 4 missing records out of 35). This is a coverage review issue; accepted source index, manifest and evidence pins remain unchanged.
- The relevant phase-integration tests and all nine OpenAPI documents pass as separately recorded in the Site checkpoint. No evidence choices or story completion are inferred from this run.

## Current aggregate contract check — 2026-10-28

- The current CI contract command completed locally with `387/389` tests; the two failures are `PL-01 validates the complete reviewed source, evidence, gap and entity snapshots` and `PL-01 admits only the reviewed accepted Controlled Evidence refresh`.
- The authoritative `node scripts/validate-pl-01-coverage.mjs` reports 20 findings across accepted Tender, Contracts, Site and Payments evidence pins. These are review findings, not permission to rewrite the accepted coverage inputs.
- GitHub run `40618418510` confirms the contract job failed in this aggregate test step; the web job passed and the API job was still running at this checkpoint. The overall workflow is not yet complete.
- No accepted source index, coverage manifest, schema, or evidence pin was changed. Keep the owner evidence review and PL-01 gate open.

## Owner-authorized CI boundary — 2026-10-28

- Owner authorized the FR-008 policy change: retain every accepted evidence pin and print all 22 current validator findings as explicitly unresolved and owner-review-required, while the aggregate CI gate permits only that exact once-each list.
- The classifier fails closed for missing, duplicate, changed, or additional diagnostics. It does not accept, replace, or rewrite evidence and does not close PL-01 or PL-14.
- Required proof: focused classifier regression, aggregate CI entrypoint, standalone/raw validator output, pin byte comparison, and owner review remain open.
