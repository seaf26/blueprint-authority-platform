# Tasks: Site Contractor Drawing Dashboard

## Brief

- **Task ID:** SITE-CONTRACTOR-DRAWING-DASHBOARD-01
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the existing dirty `feature/dashboard-login-action-gates` worktree.
- **Ownership:** Site API options/upload/review reads, OpenAPI/fixtures, authenticated Next.js BFF and Site dashboard form/queue, focused tests, this spec and Site task/verification checkpoint.
- **Required sources:** existing active signed Contract and current three-party handover; exact currently approved Design revision; immutable original Contractor drawing FileVersion; current Contractor or Consultant Contract/discipline grants and appointments.
- **Acceptance gates:** scoped MySQL upload/submit/review/approval; current-authority denial; exact version preservation; approved source appears in existing IR/RFI option reads; authenticated dashboard routes and safe DTOs; focused CI checks.
- **Out of scope:** Contract signing/activation/work-item creation, drawing rejection/resubmission, SLA/deadline policy, notifications, provider activation, deployment, real payments.

## Dependency-ordered tasks

- [ ] **T1 — locally implemented, review pending:** the current Contractor source-options endpoint has a RED/GREEN real-MySQL test (`1 test / 4 assertions`); the upload, review queue, approval, and downstream option-selection cases are recorded below and in `verification.md`.
- [ ] **T2 — locally implemented, review pending:** scoped Design options, proposal-bound private PDF upload, Consultant queue and per-drawing read are present. Focused serial MySQL tests pass (`3 tests / 16 assertions`); submit/approve/downstream selectability adds `1 test / 21 assertions`. Fresh verification passed all six focused API tests (`6 / 49 assertions`).
- [ ] **T3 — locally implemented; aggregate gate pending:** Site and aggregate OpenAPI paths include options, evidence upload, review queue/read, submit and approve. Site contract tests and validator pass (`32 tests`). `npm run validate` still fails on the broader accepted PL-01 coverage inventory's EV-TENDER, EV-CONTRACTS and EV-SITE pin/stale-operation findings; accepted evidence pins were not rewritten.
- [ ] **T4 — locally implemented, review pending:** session-bound allowlisted BFF adapters/routes cover options, upload, submit, Consultant queue/read and approval. Contractor and Consultant panels are connected with safe empty, stale, forbidden and error states. Fresh Web tests passed (`108/108`), Next typecheck/build and changed-file Biome passed. A live authenticated browser walkthrough remains part of the final end-of-goal review.
- [ ] **T5 — partial verification:** fresh independent verification passed six serial MySQL tests (`6 / 49 assertions`), Web (`108/108`), Site contracts (`32/32`), Site validator, OpenAPI lint, PHPStan, Pint, changed-file Biome, Next typecheck/build, and `git diff --check`. Aggregate validation is blocked by accepted coverage inventory findings. Node 20.20.2 is available locally although the repo requires Node 22+. The worker tasks are evidence only; owner review remains at the end of the full goal.

## Status

The end-to-end API and dashboard path is locally implemented and focused verification passes. This is not an owner-accepted Site story: aggregate coverage validation and live authenticated browser review remain open. The full web `npm run check` reports 64 existing Biome errors outside the changed files; changed-file Biome passes. The aggregate contract `npm run validate` fails on accepted PL-01 inventory findings; do not rewrite accepted evidence pins to make it green. Preserve this limitation and do not mark a story Done from a route or screen alone. Owner review remains part of final project acceptance.
