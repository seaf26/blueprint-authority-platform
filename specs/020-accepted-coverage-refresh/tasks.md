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
