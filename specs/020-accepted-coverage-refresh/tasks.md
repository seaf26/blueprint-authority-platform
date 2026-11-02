# Tasks — PL-01 accepted coverage refresh

- [x] Record the implementation brief, ownership boundary and accepted base.
- [x] Add and observe failing regressions for the new accepted evidence catalog and bounded residual next work.
- [x] Pin the Controlled Evidence record and reviewed proposed requirement mappings.
- [x] Preserve the baseline evidence digest and enforce exact new catalog/diagram/coverage/gap pins.
- [x] Update residual gaps and conceptual entity relationships without claiming runtime completion.
- [x] Run final proportional checks and record actual results.
- [x] Complete fresh independent review, correct confirmed findings and rerun proportional local checks.
- [ ] Complete authorised publication and exact-commit CI.
- [ ] Obtain Seaf's exact-result acceptance.

## 2026-10-27 full current-tree regression follow-up

- [x] Run the complete current Node 22 contract test entry point against the uncommitted review tree.
- [x] Isolate failures without changing accepted evidence pins.
- [ ] Refresh EV-TENDER, EV-CONTRACTS and EV-SITE evidence mappings only after a new exact review establishes the correct acceptance baseline.

Result: `npm test` from `contracts/` ran 405 tests: 403 passed and 2 failed. Both failures are the accepted PL-01 coverage assertions, which report 15 stale or mismatched exact pins/locators across the inherited EV-TENDER, EV-CONTRACTS and EV-SITE evidence records. The independently run phase-integration suite passed 11/11. These findings do not invalidate the previously accepted 359-test snapshot; the current review tree contains later phase/API changes. No accepted pin was rewritten.

## 2026-10-28 rerun

- Full `contracts` suite: **409 tests, 407 passed, 2 failed**. Focused PL-01 coverage and Controlled Evidence tests: **20 total, 18 passed, 2 failed**; the report enumerates 20 accepted-pin drifts across EV-TENDER, EV-CONTRACTS, EV-SITE, and EV-PAYMENTS.
- `validate-phase-integration.mjs` now passes after missing aggregate Payment route references were added. Do not rewrite evidence pins or accept the changed coverage baseline before Seaf's final review.

## 2026-11-01 owner-approved current-tree refresh

- [x] Reconcile all eleven legacy evidence records against current source files at `d450b14b4294a822b3c4404dd0a2be9ccf6a0218`; update the 33 schema/fixture/test-file pins, 54 exact test assertions, and 13 OpenAPI operation locators.
- [x] Preserve the independent `EV-CONTROLLED` record and its revision, as well as source-index, requirements, decisions, coverage, gap and proof-boundary semantics.
- [x] Restore a clean fail-closed validator baseline with no outstanding accepted-evidence drift allowlist.
- [x] Verify 35/35 reconciliation entries unchanged after refresh, focused PL-01 tests, raw and master validators, and the full Node 22 contract suite.
