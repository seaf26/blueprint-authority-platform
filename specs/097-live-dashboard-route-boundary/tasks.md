# Tasks — live dashboard route boundary

- [x] Inspect the current feature branch, route tree, signed-in dashboard, and Next.js 16 Proxy documentation.
- [x] Record the exact known template route roots and test the allow/deny path boundary before implementation.
- [x] Add the Proxy redirect and neutral message using existing dashboard components/tokens.
- [x] Verify focused web tests, Biome, TypeScript, production build, and diff hygiene.
- [x] Fresh independent verification passed with no findings requiring changes; keep final owner review open for the end-of-project review.

## Brief

- **Task:** 097 — hide template demo routes from the live dashboard.
- **Branch:** `feature/only-live-dashboard-routes`.
- **Starting revision:** `9865b4b162aa4c24c03dc08a7997d7cec0b6cb8e`.
- **Worktree:** `/Users/seafgamel/Documents/Codex/2026-10-28/dashboard-live-routes-worktree`.
- **Owned files:** `apps/web/src/proxy.ts` (or a focused helper/test), the live projects page only if needed for the redirect notice, and `specs/097-live-dashboard-route-boundary/**`.
- **Required sources:** this spec/plan, `specs/037-dashboard-current-account/brief.md`, `apps/web/AGENTS.md`, and the installed Next 16.4.2 Proxy guide at `apps/web/node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`.
- **Constraints:** preserve project/Site/Tender workflows and the existing session/BFF boundary; do not show fixture data as live; do not add payroll, inventory, or general-ledger pages; do not modify the UI component library, API, auth, dependencies, CI, accepted pins, or external services.
- **Next dependency:** after this route-safety slice, continue with the next unblocked real workflow; contract-signing activation, scoring criteria content, and payment settlement remain blocked by explicit validation items.
