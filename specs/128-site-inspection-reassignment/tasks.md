# E-01 Site inspection reassignment — task ledger

## Replacement breach identity checkpoint — 2026-11-16

- **Task ID:** E-01 / BA-E08 reassignment response-window breach identity.
- **Current revision:** `a70ae266642383ed49451c08702b5312862da5ec` on `dev`.
- **Owned files:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, `specs/152-site-reassignment-sla-window/spec.md`, and this ledger. Preserve untracked `tmp/` and unrelated state.
- **Required contracts:** `ReassignSiteInspection`, `SiteInspectionResponseWindow`, `ScanSiteNotificationDeadlines`, the current Contract/handover/outage-adjusted deadline, immutable breach identity, and the existing API/OpenAPI/BFF/localized reassignment surface.
- **Change:** source regression now repeats the overdue scan after the replacement's 17:00 UTC deadline, asserting one immutable breach still belongs to the replacement; the existing 14:30 UTC scan proves the predecessor breach is not created after a valid 13:00 UTC reassignment.
- **Checks:** do not run tests, lint, typecheck, build, browser, contract, or database checks. Run only `git diff --check` before the checkpoint. Include the lifecycle source in the coordinated Site/API/MySQL and EN/AR Web bulk verification.
- **Next dependency:** fresh independent source review followed by the coordinated bulk verification. Keep E-01 open; no penalty, payment, legal, external-notice, or production behavior is authorized.

- [x] Extend the reassignment-window lifecycle source to prove a replacement breach is unique across repeated scans and remains attributed to the replacement account.
- [ ] Include the updated lifecycle source in the coordinated bulk verification and independent review.

## Approved reassignment follow-up brief — 2026-11-13

- **Task ID:** E-01 / BA-E08 reassignment history and replacement response window.
- **Current revision:** `0d66e84` on `dev`.
- **Owned files:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, this spec and ledger, `specs/008-site-contracts/tasks.md`, and `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`.
- **Required contract:** current RE authority and current same-appointment Site Engineer target are rechecked in the service transaction; assignment history, audit, and outbox append per transfer; replacement gets a fresh four-hour window bounded by unchanged adjusted due time; existing breach stays immutable.
- **Checks:** successive-transfer source assertions now bind each command ID to its exact history row, audit `assignmentId`, and outbox `causationId`/assignment reference. The test reads the current queue after transfer two and expects the second replacement's window from 14:00 to 18:00 UTC with the original due time unchanged. No tests or quality checks were run; runtime/API/MySQL and coordinated bulk verification remain deferred.
- **Next dependency:** coordinated bulk verification and independent review. Keep E-01 open.

- [x] Add source regression proving a later transfer leaves earlier immutable assignment history untouched while binding each distinct command to its own history, audit, and outbox event and checking the final replacement's current four-hour queue window.
- [ ] Include the regression in the coordinated bulk verification and independent review.

- [x] Inspect existing E-01 deadline, claim, appointment, audit, notification, and OpenAPI sources.
- [x] Record scope, data inputs, exact acceptance, dependencies, current behavior, and deferred bulk verification in `spec.md`.
- [x] Implement append-only reassignment command/history with current-assignee projection and strict scoped Resident Engineer authority.
- [x] Add authenticated API route, aggregate OpenAPI path, Site response schema, and PHP route inventory entry.
- [x] Add localized English/Arabic dashboard action and eligible target selection.
- [x] Add synthetic API and web regression sources, including Site Engineer denial and Resident Engineer reassignment authority; do not execute them until the bulk verification phase.
- [ ] Bulk-verify Site API lifecycle, OpenAPI/route inventory, web typecheck/lint/build, and bilingual browser flow.
- [ ] Perform fresh source review; keep E-01 In Progress until full acceptance and Owner review.
