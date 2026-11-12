# LOCAL-PREVIEW-ROLE-LOGIN

- **Task:** Temporary local login buttons for available Owner, Consultant, and Contractor preview roles; one click establishes the BFF session and opens the dashboard.
- **Owned scope:** Existing preview-login page, button, route, helper, login-flow, localization, and focused test changes; this checkpoint only.
- **Contracts:** Root `AGENTS.md`, `apps/web/AGENTS.md`, existing Identity BFF session flow, and installed Next 16 Route Handler / `headers()` / `cookies()` guidance.
- **Starting revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `codex/site-grade-d-arabic`.
- **Checkpoint:** The in-progress implementation meets the requested behavior. Credentials stay server-side; the route uses password-token exchange and opaque BFF session cookies. Visibility and POST handling require explicit development opt-in, a local web host, and a local API. Owner appears only when a synthetic `.test` email is configured. English and Arabic button copy is present.
- **Checks:** `node --test scripts/preview-login.test.mjs scripts/login-flow.test.mjs` passed (7/7); focused `npx biome lint ...` passed; `npm run typecheck` passed. Browser check confirmed Owner, Consultant, and Contractor buttons render on the local login page. A local Contractor sign-in returned authenticated=true (HTTP 200), then the same test session was logged out (HTTP 204). Local-only configuration is enabled and uses the seeded synthetic preview password; the value was not displayed. `npx biome check ...` had earlier reported formatting differences in the existing dirty `src/lib/i18n/dashboard-locale.ts`; no formatter was run to avoid changing unrelated locale content.
- **Next dependency:** Seaf review of the verified result before marking the task Done.
