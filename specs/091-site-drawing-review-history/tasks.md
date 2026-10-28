# Tasks

- [x] Record the task brief, exact owned files, baseline and dependencies.
- [x] Add MySQL RED tests for each review outcome, exact version, series revision and parent denials.
- [x] Implement the immutable review-history and drawing-series persistence within Site.
- [x] Publish/validate Site OpenAPI, fixture IDs and validator coverage.
- [x] Complete final isolated-MySQL regressions, PHP quality checks, Site contract tests, OpenAPI lint and diff check; Owner acceptance remains open.
- [x] Record actual results and unresolved Penalties integration; leave Owner acceptance open.

## Current task brief — 2026-10-28

- **Task:** SITE-DRAWING-DECISIONS-01.
- **Owned files:** Site drawing review/submission services, repositories, DTOs, Site migrations, `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`; Site OpenAPI/fixtures/validators and verification record. No Identity permission vocabulary, Penalties calculations, Payments, signatures, or provider files.
- **Contracts:** `spec.md`; approved Notion decisions PEN-01 / DEC-11 and DEC-13; Site contract `specs/072-site-contractor-drawing-dashboard/`; current Site source/evidence rules.
- **Baseline:** original checkout branch `feature/dashboard-login-action-gates`, base `afcd8606be0f522a653d397c4d515a0082b3bca4`; it has user-owned untracked task spec/plan materials and was not modified. Isolated implementation branch `feature/site-drawing-decisions-01` is at the same base.
- **Dependencies:** existing active Site contract/handover, exact Consultant appointment/grant, exact Design approval and Controlled Evidence version. A signed Penalties rate/version is intentionally not consumed by this slice.
- **Required checks:** fresh disposable MySQL; focused Site drawing and inspection-source regressions; Site contract tests/validator and OpenAPI lint; Pint; PHPStan; `git diff --check`.
- **Next:** after API verification, add Consultant review and Contractor revision controls to the existing dashboard. No story or gate becomes Done without end review.

## Implementation checkpoint — 2026-10-28

- **Level:** Level 1 implementation worker. No browser, deployment, merge, push, Penalties, Payments, provider, or accepted-evidence-pin changes.
- **RED:** the fresh disposable-MySQL run of the two new drawing tests returned the expected `400` response for `rejected` and `revise-and-resubmit`, because the previous API schema accepted only `approved-for-field`.
- **Implemented:** Site now records one immutable Consultant decision per submitted drawing, assigns a stable drawing-series ID/revision, and accepts a next drawing only through the exact negative parent review. A parent review can have only one child; stale, cross-Contract, duplicate-child and approved-parent paths return conflicts without writes.
- **Green evidence so far:** the final serial disposable-MySQL regression command passed `3` tests / `54` assertions for the prior approved flow plus the rejection and exact-parent revision flows. Pint and PHPStan have run; contract validation is recorded in `verification.md`.
- **Ruling:** a migration trigger assigns a unique initial series ID/revision to legacy/raw inserted Site drawing rows, while the command service always supplies its own exact series values. This preserves historical rows during migration and avoids weakening the new command boundary. Cost if wrong: an out-of-band raw insert can create a new series instead of being rejected; application commands remain protected.
- **Open:** no Penalties calculation, rule lookup, charge, financial status, payment change, or accepted evidence pin exists. Owner story/gate acceptance remains open.

## Delivery checkpoint — 2026-10-28

- **Independent verification:** complete. It fixed a duplicate-number migration failure and a cross-number revision-lineage bypass; focused MySQL, migration, static, contract, and OpenAPI checks passed. Exact evidence is in `verification.md`.
- **Commit and push:** `7d3b5ed81ca6ab5efedf2280a487d14621aa604d` pushed to `feature/site-drawing-decisions-01` in the private GitHub repository.
- **Hosted CI:** run `40599309959` was in progress when checked.
- **Owner review:** remains open. No merge or deployment.
