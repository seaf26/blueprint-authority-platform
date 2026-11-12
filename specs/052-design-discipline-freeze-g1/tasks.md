# Tasks

## DESIGN-FREEZE-G1-DASHBOARD-01 — active local checkpoint; Owner review pending

- **Brief:** Connect the authenticated Design readiness/freeze APIs to the adopted dashboard, showing the server-owned five-discipline state and server-returned blockers. Keep the actual freeze gate, authorization, CSRF, idempotency, immutable package versioning, and Tender publication boundary on the server.
- **Owned areas:** existing Design readiness dashboard/BFF presentation and tests; focused Design API evidence only where needed; this task and verification record.
- **Required sources:** `specs/052-design-discipline-freeze-g1/brief.md`, Design OpenAPI/readiness response, current Design freeze service, and the root/API/Web `AGENTS.md` contracts.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; all pre-existing modified and untracked work remains preserved.
- **Constraints:** no client-side readiness inference; show actions only from the scoped server projection; use same-origin server session and CSRF-protected BFF command; do not change grants, freeze/Tender business rules, accepted pins, migrations, or the shared MySQL schema.
- **Checks:** focused Design API evidence, PHPStan/Pint, Design schema/validator/OpenAPI, focused BFF/dashboard tests and changed-file Biome, Next typecheck/build, `git diff --check`. The configured MySQL schema may be read only and must not be reset or migrated.
- **Next dependency:** fresh independent verification and Seaf review of the exact local diff. BA-D05, BA-D13, and G1 remain open; no owner acceptance is implied.

- [x] Preserve the dashboard/BFF path’s server-session, CSRF, scoped-action, and refresh boundaries in focused tests.
- [x] Add a fail-closed dashboard regression for contradictory five-discipline readiness blockers and concealed access.
- [x] Run the current scoped API, contract, static-analysis and formatting checks and record exact outcomes in `verification.md`.
- [ ] Owner review and acceptance; do not mark BA-D05, BA-D13, or G1 Done.

## D-05 AC3 frozen-evidence mutation regression follow-up — 2026-11-12

- [x] Extend `DesignTransmittalTest` to cover upload and attachment against a pre-freeze revision reservation after its discipline is frozen.
- [ ] Execute the focused API regression only in an approved disposable database environment; execution is deferred for this checkpoint.
- D-05 remains Review; this regression-source change does not alter the freeze policy or mark BA-D05, BA-D13, or G1 Done.
