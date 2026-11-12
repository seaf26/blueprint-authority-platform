# Implementation checklist — TENDER-OPENING-WORKSPACE-I18N-01

**Status:** In progress; bulk verification deferred.

## Task 1 — Localized workspace messages

- [x] Add matching EN/AR message groups for the workspace, blockers, committee configuration, and check-in actions.
- [x] Include denied/unavailable/configuration-missing/empty/pending/success/conflict/invalid/network copy and localized role labels.
- [x] Keep server enum values and request contracts unchanged by source review.

## Task 2 — Server workspace and metadata

- [x] Resolve `ba_locale` and apply `lang`/`dir` to all workspace outcomes.
- [x] Resolve authorized project locale/timezone for opening rows and committee workspace, with account-locale/UTC fallback.
- [x] Localize metadata, heading/descriptions, readiness, attendance, committee, role, blocker, and official-opening-unavailable copy.
- [x] Format dates and numeric thresholds using project-locale-aware formatters; render IDs LTR.

## Task 3 — Configuration and check-in actions

- [x] Pass localized copy and locale from the Server Component.
- [x] Localize every form/status string; add locale language/direction and logical alignment.
- [x] Preserve route, body, idempotency, CSRF, error-code and refresh semantics exactly by source review.

## Task 4 — Regression source and task evidence

- [x] Add focused source assertions for EN/AR copy, `lang`/`dir`, date/number locale, error copy, fallback labels, and unchanged API security/request shapes. Leave unexecuted.
- [x] Record the implementation checkpoint and explicitly defer verification.
- [x] Preserve the financial-envelope blocker and do not add official opening/minutes/signature actions.
- [x] Add only scoped `project_id` presentation context to opening reads and shared OpenAPI; preserve current Tender authorization.

## Deferred bulk verification

- [ ] Run focused source regression and applicable web foundation/Biome/typecheck/build checks.
- [ ] Review exact request contracts against API routes and Tender OpenAPI.
- [ ] Perform authenticated EN/AR browser walkthrough only with a dedicated synthetic committee fixture and existing local credential gate.
- [ ] Keep T-05/W-05 incomplete pending full acceptance and Owner review.
