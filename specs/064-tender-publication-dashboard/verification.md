# Tender publication dashboard — verification

- **Worktree:** local, uncommitted changes on `feature/dashboard-login-action-gates`; baseline revision `eacc924`.
- **Database:** MySQL is alive on `127.0.0.1:3306`; `blueprint_authority_platform_test` is selected for API feature tests.
- **Web contract/data:** `node --test scripts/dashboard-data.test.mjs` — 39/39 passed, including active work-field loading, publication payload forwarding, blocker preservation, malformed catalogue projection and invalid project rejection.
- **Web foundation:** `npm run test:foundation` — 49/49 passed.
- **Web checks (Node 22):** `npm run lint` passed (17 warnings and 611 informational diagnostics across the adopted UI codebase); `npm run typecheck` passed; `npm run build` passed and lists `/dashboard/projects/[projectId]/tenders/new` and `/api/projects/[projectId]/tenders/publish`.
- **API:** full MySQL suite passed, 241 tests and 1,503 assertions. Tender publication/evaluator focused checks passed, 17 tests and 146 assertions.
- **Contracts (Node 22):** full `npm test` ran 365 tests; 363 passed and 2 failed in `validate-pl-01-coverage.test.mjs` (complete reviewed source snapshot and accepted Controlled Evidence refresh). Diagnostics report EV-TENDER fixture/pin mismatch and stale/fabricated operation references in EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12. These accepted pins were not edited.
- **Current behavior:** dashboard field choices come from the authenticated API. Publication is sent through the server-side BFF with CSRF and an idempotency key. The API remains authoritative for role, freeze, work-field and exact-version gates. Published is shown only after a success response.
- **Limitations:** the dashboard asks the user to enter exact file-version IDs manually because no project-scoped ControlledEvidence picker exists. The screen only creates full-project scope. Work-field values/admin authority, project-field rubric content/threshold, restricted Tender files, sealed bids, addenda, bid opening, award, LOA, and recipient notifications remain open.
- No commit, push, merge, deployment, provider activation, or real payment occurred. T-01 and BA-T01 remain in progress/unverified until owner review.
