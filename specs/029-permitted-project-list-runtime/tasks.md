# Tasks — permitted project list runtime

- [x] Add the authenticated `/api/v1/projects` route and closed response shape.
- [x] Persist grant context and restrictions without broadening existing grant rows.
- [x] Derive candidate IDs from current direct project grants with `project.read`.
- [x] Require one matching grant tuple, matching company, record-state restriction, and Owner relationship or an applicable Design appointment.
- [x] Apply the same predicate and selector rules to project detail reads.
- [x] Add phase, discipline, and exact Design discipline narrowing.
- [x] Add deterministic bounded ID pagination and actor/context/page-size-bound signed cursors.
- [x] Cover empty results, direct scope, de-duplication, revocation, restriction mixing, cursor binding, and Design v3 selection.
- [ ] Owner review of the exact local result.
- [ ] Cross-slice implementation follow-up: grant issuance now persists accepted context/restrictions and the generic policy enforces them in `specs/030-scoped-grant-runtime-enforcement/`; the Next dashboard reads `/api/v1/me` and `/api/v1/projects` through the server session in `specs/031-dashboard-permitted-projects/` and `specs/037-dashboard-current-account/`. Do not duplicate these implementations. Keep their acceptance open for end-of-goal review and current MySQL verification.
