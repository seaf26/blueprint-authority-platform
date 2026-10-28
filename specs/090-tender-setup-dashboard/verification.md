# Verification record — 28 Oct 2026

## Implemented locally

- Server-side BFF reads the protected catalog and exact Project + Work Field criteria history with the current session's Bearer token.
- Same-origin mutation routes validate session cookie, trusted Origin, CSRF, UUID path parameters, strict input allowlists, and the idempotency header before forwarding catalog create/update and criteria create/activate commands.
- The command adapter restricts requests to the four Tender setup API routes. It does not allow the browser to choose an arbitrary API path.
- Dashboard has live catalog create/edit/retire controls and an exact-pair criteria history/version editor. It requires an operator-entered Project UUID because a Platform Project directory API is not approved. It shows a denied state when the API says the current account lacks permission.
- No sample catalog/rubric, administrator grant, account, provider setup, or deployment was added.

## Checks

- RED: focused dashboard-data tests initially failed because the Tender setup adapters were not exported; they then passed after implementation.
- RED: Tender setup route and page tests initially failed because those routes/pages were absent; they passed after implementation.
- Regression RED: a non-string API route caused an adapter exception; route validation now returns `invalid` and the test passes.
- `npm run test:foundation`: **127/127 passed**.
- `npm run typecheck`: **passed** (`next typegen` and `tsc --noEmit`).
- Isolated copy build: the default Turbopack attempt could not resolve `next` through the external `node_modules` symlink. Re-running the isolated copy with `npm run build -- --webpack` passed and included `/dashboard/tenders/setup`. The existing dev server's `.next` output was left undisturbed.
- Focused Biome on the new page, routes, tests, navigation, and lint checks for touched source files passed. Full formatting check still reports formatting differences in the large shared BFF/data/test files; those contain prior local work and were not broadly rewritten.
- `git diff --check`: **passed**.

## Remaining

- The protected Platform administration flow that grants `tender.setup.manage` has not been implemented; no test/admin grant was seeded. Until that flow exists, normal accounts may receive the expected access-required state.
- No authenticated browser session with the exact permission was available for a live mutation walkthrough.
- Owner acceptance and Tender story/gate acceptance remain open. The implementation checkpoint was committed as `acc53f6` and pushed to `feature/dashboard-login-action-gates`; hosted CI is running. No merge or deployment occurred.

## Isolated-worktree re-verification — 2026-10-28

- **Task brief:** validate the already-present Tender setup dashboard against the local `087`, `089`, and `090` contracts only. No product source, API contract, permission, grant, fixture, provider, deployment, or external checkout was changed.
- **Checkout:** `/Users/seafgamel/Documents/Codex/2026-10-28/site-drawing-review-dashboard-implementation/work/site-drawing-decisions-01-dashboard`, `feature/site-rfi-answer-inspection-link` at `a2223bb`. The dashboard/BFF implementation is already in this branch ancestry through `acc53f6`; it uses the current server-side session, Bearer token, exact API routes, route allowlist, trusted-origin/CSRF validation, and idempotency headers.
- **Web verification:** from `apps/web`, `npm run test:foundation` passed **127/127**; `npm run lint` exited **0** with existing repository-wide Biome diagnostics (13 warnings and 610 informational class-order diagnostics outside this slice); `npm run typecheck` passed; `npm run build -- --webpack` passed and emitted `/dashboard/tenders/setup` plus the four `/api/tender-setup/...` routes.
- **Contract verification:** from `contracts`, `node --test scripts/validate-tender.test.mjs` passed **28/28** and `npm run lint:openapi` passed all **9** public documents (the inherited Foundation health 4XX warning and Node/Redocly update notices remain). `npm run validate` remains blocked by the existing PL-01 accepted-evidence pin drift across Identity, Tender, Contracts, Site, and Payments; no accepted evidence pin was altered.
- **Diff check:** `git diff --check` passed before this evidence update. Story/gate and owner acceptance remain open; the protected Platform grant-provisioning flow and an authenticated operator session remain the next dependencies for a live mutation walkthrough.
