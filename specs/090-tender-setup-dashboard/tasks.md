# Tender setup dashboard tasks

- [x] Add typed dashboard-data contracts and tests for catalog/history reads and setup writes.
- [x] Add server-side BFF calls and same-origin CSRF-protected routes for the existing API commands.
- [x] Add a protected dashboard page and simple operator forms using shared dashboard components.
- [x] Run focused tests, focused Biome lint, strict typecheck, isolated production build, and diff checks; record exact results.
- [ ] Owner review of the live dashboard and workflow evidence (still open).

## Isolated-worktree verification checkpoint — 2026-10-28

- **Task / ownership:** re-verify the committed Tender setup dashboard only; `specs/090-tender-setup-dashboard/{tasks,verification}.md` are the sole owned files for this checkpoint. Required contracts inspected: `087`, `089`, and `090`.
- **Revision:** `feature/site-rfi-answer-inspection-link` at `a2223bb`; the implementation is already reachable through `acc53f6`, so no duplicate UI/API implementation was added.
- **Exact evidence:** `apps/web: npm run test:foundation` (**127/127**), `npm run lint` (exit 0; inherited 13 warnings/610 infos), `npm run typecheck` (passed), and `npm run build -- --webpack` (passed); `contracts: node --test scripts/validate-tender.test.mjs` (**28/28**) and `npm run lint:openapi` (9 documents, passed); `git diff --check` (passed before this record).
- **Open dependency:** `contracts: npm run validate` is blocked by pre-existing PL-01 evidence-pin drift, and live dashboard mutation evidence requires the not-yet-implemented protected Platform grant-provisioning flow plus an authenticated exact-permission session. No grant, seed, fixture, deployment, merge, provider, or payment action occurred.
