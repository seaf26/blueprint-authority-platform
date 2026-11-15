# Implementation checklist — DESIGN-COMMENT-WORKSPACE-I18N-01

**Status:** In progress; bulk verification deferred and owner review pending.

## Task 1 — Localized copy and display labels

**Files:** `apps/web/src/lib/i18n/dashboard-locale.ts`

- [x] Add matching English and Arabic message shapes for inbox, detail/history, states/classifications, and every client action status/label.
- [x] Keep unknown server values readable and preserve raw enums in requests.
- [x] Ensure user-authored text is never translated or rewritten.

## Task 2 — Inbox and detail presentation

**Files:** the two comment `page.tsx` files listed in `spec.md`.

- [x] Resolve the configured project locale with `ba_locale` fallback, set page `lang`/`dir`, and localize all page-owned copy.
- [x] Add localized display mapping with safe fallback for classifications, states, viewer-side values, and transitions.
- [x] Use explicit locale date/time and localized version/cycle numerals.
- [x] Keep opaque identifiers LTR/bidi-safe and user-authored text `dir="auto"`.
- [x] Use logical spacing/alignment for the updated page structure.

## Task 3 — Client action copy

**File:** `comment-actions.tsx`.

- [x] Receive localized copy from the Server Component and localize all labels, validation and API/network outcomes.
- [x] Preserve endpoint, payload, security, idempotency, state gating, and refresh behavior exactly by source inspection.
- [x] Set language/direction on the interactive region and retain accessible status announcements.

## Task 4 — Regression source and records

**Files:** new `apps/web/scripts/design-comment-localization.test.mjs`; this spec; `specs/048-design-review-comment-loop/verification.md`.

- [x] Add source-level regression assertions for both locale messages, project-locale precedence, RTL/LTR attributes, date locale, identifier bidi handling, known labels and safe fallbacks, and action copy injection. Do not execute it now.
- [x] Record implementation checkpoint and explicitly defer all verification.
- [x] Verify synthetic data/account/password source documentation is accurate without opening or exposing secrets.

## Deferred bulk verification — do not execute during implementation

- [x] Focused localization regression source exists at `apps/web/scripts/design-comment-localization.test.mjs`; execution remains deferred to the coordinated bulk pass.
- [ ] Web lint, typecheck, and production build.
- [ ] Authenticated EN/AR browser walkthrough with synthetic transmittal/comment data, covering empty, inaccessible, load failure, action permissions, and history states.
- [ ] Review exact diff and confirm API requests/security behavior is unchanged.
- [ ] Update parent Design checkpoint only with evidence from the bulk pass; retain In progress until owner acceptance.
