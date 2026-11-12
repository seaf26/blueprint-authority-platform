# Implementation checklist — SITE-NOTIFICATION-TITLE-BIDI-01

**Status:** In progress; verification deferred.

## Task 1 — Preserve natural title direction

- [x] Wrap the unchanged notification title in `<bdi dir="auto">`.
- [x] Leave category, date, unread state, filter, and navigation behavior untouched by source review.

## Task 2 — Regression source and evidence

- [x] Add a focused source regression and leave it unexecuted.
- [x] Record an implementation checkpoint without advancing W-05 or PL-16.

## Deferred bulk verification

- [ ] Run the focused regression, relevant Web lint, typecheck, and build.
- [ ] Walk mixed-language notification titles in EN/AR using authorized synthetic data.
- [ ] Keep parent tasks open pending full acceptance and owner review.
