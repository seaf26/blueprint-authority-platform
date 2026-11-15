# Payments Contract completion and defect history panel

## Brief

- **Task:** Add a read-only bilingual view of Contract Completion and defects-liability history to the existing project-scoped Contract Payments closeout workspace.
- **Owned files:** Payments page and history panel, dashboard EN/AR dictionary, focused Web source regression, this spec, Payments closeout verification checkpoint, full-completion plan, and repository checkpoint.
- **Base:** current local `dev` checkout; preserve the pre-existing untracked `tmp/` path.
- **Source contract:** reuse `contractCompletionWorkspace` and the strict Contract Completion BFF/API parser. Use the project ID from the resolved project Contract and require the returned completion workspace project and Contract IDs to match before rendering history. Reuse the existing same-origin exact-file completion preview route and bounded preview component.
- **Verification:** source regression is added; executable checks, browser walkthroughs, lint, typecheck, builds, API/DB checks, and migrations are deferred to the coordinated bulk pass. `git diff --check` is permitted.

## Acceptance

1. The Payments workspace presents Owner CEO approval independently from configured defects-liability duration and the API's completion/DLP effectiveness state, along with defect reports, corrections, closure decisions, event timestamps, and exact linked evidence previews from the authorized Completion workspace.
2. Populated history, an empty defect list, and unavailable or mismatched scope render distinct states. An empty list is explicitly not evidence of payment, retention, or release eligibility.
3. The view is read-only. It does not change payment state, calculate retention, infer release eligibility, or modify IPC/payment/retention/release gates.
4. English and Arabic copy is dictionary-backed. The Payments project RTL wrapper is respected; date and time values use the active locale and project timezone; technical IDs use LTR isolation.
5. Source regression assertions cover exact BFF use and scope binding, populated/empty/unavailable states, financial boundary copy, existing exact-file preview integration, and bilingual/direction/date handling.

## Coding checkpoint — 2026-11-15

Implemented the panel with the existing read-only Contract Completion BFF/API contract. No Completion API, Payments API, payment state, calculation, task status, or release rule changed. Regression source was added but not run. Verification remains deferred to the coordinated Web/Contracts/Payments bulk pass and independent review.

## Independent review correction — approval versus DLP effectiveness

The Completion projection defines `effective` only when the current certificate has a matching Owner CEO approval **and** a configured DLP duration. A false `effective` value alone therefore cannot be labeled as awaiting countersignature. The Payments panel now reads `owner_ceo_approval` independently, shows the configured duration separately, and uses `effective` only for the combined completion/DLP state. When not effective, copy identifies whether approval, duration, or both remain missing. English and Arabic source assertions cover the distinct approval-present/duration-missing and approval-missing cases. Regression execution remains deferred.
