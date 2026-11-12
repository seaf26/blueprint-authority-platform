# Implementation plan — project notification read controls

## Baseline and data

- Base revision: `a246ae9` on the shared `dev` branch.
- Synthetic API scenario: existing `DesignTransmittalTest` receipt/assignment fixture. Project `75000000-0000-0000-0000-000000000001`; Owner Technical Reviewer account `65000000-0000-0000-0000-000000000003`; transmittal and notification IDs are created by the feature scenario.
- UI acceptance role: local Owner Technical Reviewer preview session with the same project grant. Do not put login secrets in the spec, fixture, or source repository.
- Source behavior: the current transmittal must remain received, assigned to this reviewer, and at the same business revision; the project-scoped `design.workspace.read` authority must remain active.

## Work

1. Add explicit API POST commands for one notification and all currently visible notifications. Recheck account and module-owned source resolver inside transactions. Use row locks for single and bounded keyset batches for bulk updates; skip inaccessible or stale sources.
2. Add BFF functions and same-origin route handlers. Require trusted Origin, valid CSRF, UUID path values, and an empty JSON command body. Keep API calls private/no-store and use the existing session refresh rotation.
3. Add a Design review client panel with per-notice and mark-all controls, no optimistic state changes, visible failure feedback, and locale-aware EN/AR labels.
4. Update Design OpenAPI, aggregate OpenAPI, route inventory, feature spec, and regression sources together.
5. Defer all execution of tests, lint, PHP analysis, route/OpenAPI validation, web build, and browser role walkthrough to the coordinated bulk pass.

## Acceptance evidence to collect later

- Authorized single read, idempotent retry, and visible `readAt` update.
- Mark-all changes valid unread notices and skips stale, reassigned, wrong-recipient, revoked-grant, and cross-project rows.
- Invalid command payload, unauthorized target, and CSRF/origin failure cause no read-state changes.
- EN/AR page shows usable keyboard controls and updates only after confirmed server success.
- API/MySQL regression suite, Web foundation regression, contract validator/route inventory, lint/typecheck/build, and authenticated browser walkthrough all pass before task status/evidence updates.
