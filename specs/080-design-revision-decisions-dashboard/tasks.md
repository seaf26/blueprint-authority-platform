# Tasks

## DESIGN-REVISION-DECISIONS-DASHBOARD-01 — local implementation

- **Status:** Implemented locally; not accepted.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- [x] Allow the scoped revision projection to represent pending CEO, approved, and rejected states while failing closed if a decided revision lacks its exact evidence version.
- [x] Add same-origin, CSRF-protected BFF commands for exact-revision technical sign-off and CEO approve/reject.
- [x] Preserve the same command ID across ambiguous retry outcomes; require a rejection reason.
- [x] Add state-specific dashboard controls and status labels without changing freeze behavior.
- [x] Verify relevant MySQL Design API decision tests, web foundation tests, changed-file Biome, Next typecheck, and production build.
- [ ] Authenticated browser/API walk-through against a local synthetic project.
- [ ] End review and acceptance of the exact verified result.

### Local authenticated smoke — 2026-10-27

- Demo sign-in now reaches the dashboard. The synthetic user has one local Client account and no grants; the dashboard correctly shows an empty project list.
- This validates only authentication and the no-project state. End-to-end Design actions still need a synthetic project with real API-backed scoped grants and remain open for the final review.

The local implementation does not close W-02, D-05, BA-D05, BA-D13, or G1.
