# Tasks — dashboard permitted projects

- [x] Add a server-only data loader with session validation, refresh-token rotation, and one retry after a rejected access token.
- [x] Allowlist the project response and fail closed on malformed data or API outage.
- [x] Replace synthetic home-screen metrics with the authenticated project list and empty/error/pagination states.
- [x] Add the data-loader tests and register them in the frontend foundation test command.
- [x] Run the production build and confirm the page compiles (`npm run build`, 2026-10-26).
- [x] Review local behavior against an authenticated local API and dashboard session (BFF sign-in and `/dashboard/default` returned HTTP 200; no-project-access state confirmed; temporary test session revoked and removed, 2026-10-26).
- [ ] Owner review of this exact local result.
