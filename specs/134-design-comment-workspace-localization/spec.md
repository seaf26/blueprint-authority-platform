# Design comment workspace localization

## Task identity

- **ID:** DESIGN-COMMENT-WORKSPACE-I18N-01
- **Status:** In progress; implementation is not verified and is not owner accepted.
- **Purpose:** Make the existing project-scoped Design comment inbox, detail/history, and permitted response actions usable in English and Arabic, including RTL layout and locale-aware dates.
- **Change boundary:** Presentation and localized copy only. Preserve current API calls, exact project/comment scope, authorization-derived action visibility, request payloads, command/idempotency behavior, CSRF handling, and workflow transitions.
- **Checkout:** `codex/site-grade-d-arabic`, a shared checkout with extensive unrelated pre-existing changes. Edit only the owned files below; leave all unrelated changes and `tmp/` untouched.
- **Verification policy:** Add source regression coverage if useful, but do not run tests, lint, typecheck, build, browser automation, diff checks, or other verification during this coding batch. Run these together in the later bulk-verification phase.

## Current state and gap

The project-scoped inbox and comment detail/actions are already implemented at the owned page paths. They currently hard-code English, use browser-default date formatting, and do not establish an RTL language boundary. This task does not complete the broader Design comment workflow or close BA-D07–09; optional markup/meeting references, delivery policy, MySQL verification, and owner acceptance remain separate.

## Detailed acceptance criteria

1. All interface-owned visible copy on the inbox, detail/history, and action forms is supplied by `dashboardMessages` in English and Arabic. This includes page/card titles and descriptions; back/next links; inaccessible, failed, and empty states; classification/status labels; response/history labels; exact-revision explanation; permitted action headings, helper text, field labels, button states, validation, API outcome and network error messages.
2. Each page sets `lang="en"` or `lang="ar"` and matching `dir="ltr"` or `dir="rtl"` from the effective project locale: use the project's configured `uiLocale` when set, otherwise the existing `ba_locale` cookie resolved with `resolveDashboardLocale`.
3. Layout uses logical spacing/alignment where changed. Technical identifiers (project, comment, revision, record and business version references) render in an explicit LTR/bidi-safe element; user-authored comment text, responses and explanations remain unchanged and use automatic text direction.
4. Known Design classifications, states, viewer-side labels, and history transitions have localized display labels. Unknown server values remain legible through a safe humanized fallback; server values and enum strings sent to APIs remain unchanged.
5. Recorded response/history times use an explicit locale (`en-GB` for English and `ar-EG` for Arabic) and stable date/time options. Version/cycle numerals follow the page locale where displayed, while opaque IDs stay LTR.
6. The client action component receives localized presentation copy from its Server Component. It retains its existing endpoint paths, methods, headers, credentials mode, CSRF checks, validation semantics, request JSON fields, command IDs, conflict handling, authorization-derived visible actions, and router refresh behavior.
7. Regression source coverage describes both locales, page language/direction, bidi treatment, locale date formatting, fallback labels, and action copy injection. Add it without execution in this batch.
8. No API, database, authorization, workflow, seed-data, preview-login, or environment changes are made. No password or other secret is copied into tracked files, logs, or chat.
9. This task remains **In progress / unverified** until deferred bulk checks and an authenticated EN/AR browser walkthrough have been completed and the exact result accepted.

## Dependencies and owned files

- Existing locale resolver and dictionaries: `apps/web/src/lib/i18n/dashboard-locale.ts`.
- Existing BFF reads and scoped contracts: `apps/web/src/server/auth/bff` and `apps/web/src/server/auth/dashboard-data.mjs` (read-only for this task).
- Inbox: `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/comments/page.tsx`.
- Detail/history: `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/comments/[commentId]/page.tsx`.
- Interactive actions: `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/comments/[commentId]/comment-actions.tsx`.
- Source regression coverage: `apps/web/scripts/design-comment-localization.test.mjs`.
- This specification and checklist: `specs/134-design-comment-workspace-localization/spec.md` and `tasks.md`.
- Existing Design acceptance checkpoint: `specs/048-design-review-comment-loop/verification.md`.

## Synthetic browser data and local identities

- The local Design revision baseline is described in `specs/121-design-revision-preview-seed/spec.md` and is provisioned by `php artisan design:preview-seed` from `apps/api` when its local-only prerequisites and guards are satisfied. Its deterministic Structural revision alone does **not** contain an issued transmittal or a review comment.
- To exercise the inbox and actions, use the existing Design UI/API workflow with synthetic records: issue a transmittal as the Consultant; record receipt and assign an Owner Technical Reviewer; then create a review comment against an exact revision included in that received transmittal. Use the assigned Consultant identity to exercise response/resolve actions and the assigned Owner reviewer to exercise dispute/close actions where current state permits.
- Existing role identities are listed in spec 121 and the local preview role map `apps/web/src/server/auth/preview-login.mjs`: `preview.design-consultant@example.test`, `preview.design-document-controller@example.test`, `preview.design-owner-document-controller@example.test`, and `preview.design-owner-reviewer@example.test`. Use the role appropriate to each authorized step; no role or grant is added by this task.
- Preview sign-in is available only under existing local/development/host gates. The Web password is held in ignored `apps/web/.env.local` as `LOCAL_PREVIEW_LOGIN_PASSWORD`; the API seed reads `DESIGN_PREVIEW_PASSWORD` or its documented `SITE_PREVIEW_PASSWORD` fallback from ignored `apps/api/.env`. The Web and API values must match for the selected seed path. **Do not read, print, record, or commit password values.** The credentials are local synthetic credentials, not real-user accounts.
- If the local synthetic transmittal/comment chain has not been prepared, the browser walkthrough is blocked until that normal synthetic workflow is created. Do not claim a seeded comment exists or invent a fixture in this UI task.

## Deferred bulk verification

At the later bulk-verification checkpoint, run the focused source regression, applicable web lint/typecheck, and production build, then walk inbox/detail/actions in both locales using the synthetic records above. Include empty, inaccessible/denied, failed-load, permitted-action, no-action, and state-specific labels; confirm Arabic direction, identifier readability, locale date output, unchanged request contracts, and keyboard operation. Record outcomes here and in `specs/048-design-review-comment-loop/verification.md`; do not mark the parent Design workflow Done based on this slice.
