# F-01 claim quantity provenance checkpoint — 2026-11-08

## Scope and basis

- Task: F-01 quantity-only IPC claim checkpoint.
- Repository revision reviewed: `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.
- Acceptance source reviewed: live Notion F-01 task `40036430-8dec-8114-a476-f1b4c910aa1e` and `specs/009-payments-closeout-contracts/spec.md` / `verification.md`.
- Existing server contract reviewed: the Payments API submits immutable quantity lines only, pins the accepted Site quantity ID and business version, checks A/B source eligibility and remaining quantity transactionally, and carries Grade B conditions. Its response already returns `acceptedQuantityRef` and `claimedQuantity` per line.

## Implemented safe slice

The web BFF now treats a 2xx IPC response as submitted only when every returned line exactly matches a requested accepted-quantity ID, accepted-quantity business version, and claimed quantity. It rejects duplicate returned source references, malformed quantities, missing lines, and any mismatch as `unavailable`.

This preserves the existing server-side authorization, tenant/project/contract scope, idempotency, transaction, quantity-consumption, and immutable-history behavior. It adds no request field, mutation, state transition, default, or calculation.

The synthetic BFF regression proves the normal exact-version response succeeds and a response referring to the same accepted quantity at a different business version fails closed.

## Files changed

- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/scripts/dashboard-data.test.mjs`

## Explicitly not changed

- No BOQ prices, rates, money amounts, gross/net previews, certification rules, payment eligibility, invoices, bank details, transfers, or external effects.
- No API, database, migration, OpenAPI, or Site/Contract source contract change.
- No commercial formula or default was introduced.
- No tests, database commands, or migrations were run.

## Local hygiene

- `node --check apps/web/src/server/auth/dashboard-data.mjs` — passed.
- `node --check apps/web/scripts/dashboard-data.test.mjs` — passed.
- `git diff --check -- apps/web/src/server/auth/dashboard-data.mjs apps/web/scripts/dashboard-data.test.mjs` — passed.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-f01-claim-quantity-report.md` — passed (the expected untracked-file exit code was handled).

## Remaining F-01 boundary

F-01 is not complete. Commercial preview terms, including period/rate/value logic, remain unresolved by the approved specifications and were intentionally left unavailable. Full acceptance still requires the broader evidence for source eligibility, duplicate consumption, Grade B warning carriage, and immutable submission across the API/UI contract.
