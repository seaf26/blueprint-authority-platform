# Implementation checklist — PAY-IPC-DASHBOARD-I18N-01

**Status:** In progress; verification deferred.

## Task 1 — Localized payment dashboard copy

- [x] Add matching English/Arabic copy for page, Contractor, QS, and RE panels.
- [x] Pass locale to panels; set `lang`/`dir`; localize page metadata and timestamp formatting.
- [x] Preserve LTR technical values and natural direction for source descriptions.
- [x] Clarify in EN/AR that quantity claims and reviews are available while later-stage closeout actions remain gated.

## Task 2 — Preserve workflow semantics and regression sources

- [x] Preserve every route, method, payload, CSRF/idempotency header, retry, version, and refresh behavior by source review.
- [x] Update existing QS/RE regression expectations and add focused Contractor/i18n source coverage; do not execute it.
- [x] Record a concise implementation checkpoint; keep parent task statuses unchanged.

## Deferred bulk verification

- [ ] Run focused Contractor/QS/RE regressions, relevant Web lint, typecheck, and build.
- [ ] Walk the authenticated Contract Payments workflow in EN/AR after scoped preview identities/data exist.
- [ ] Confirm no monetary/payment effects and preserve all project boundaries.
