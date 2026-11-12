# Implementation checklist — SITE-INSPECTION-HISTORY-STATUS-I18N-01

**Status:** In progress; verification deferred.

## Task 1 — Localize known workflow states

- [x] Render known inspection state enums from the existing English/Arabic dictionary.
- [x] Keep unknown values readable with bidi isolation.
- [x] Preserve user-entered content, timestamps, numbers, record links and BFF behavior by source review.

## Task 2 — Regression source and evidence

- [x] Add a focused source regression for dictionary mapping and unknown-state fallback; leave it unexecuted.
- [x] Record a concise implementation checkpoint in `specs/008-site-contracts/verification.md` without changing parent task status.

## Deferred bulk verification

- [ ] Focused source regression, web lint, typecheck and build.
- [ ] Authenticated English/Arabic browser walkthrough after authorized synthetic active Site data is available.
- [ ] Keep W-05 and E-01/E-02/E-03 open pending complete acceptance and owner review.
