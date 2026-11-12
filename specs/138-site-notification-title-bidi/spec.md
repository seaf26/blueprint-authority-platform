# Site notification title bidirectional display

## Task identity

- **ID:** SITE-NOTIFICATION-TITLE-BIDI-01; contributes to W-05 and does not close W-05 or PL-16.
- **Status:** In progress; implementation is not verified or owner accepted.
- **Purpose:** Display arbitrary Site notification titles in their natural text direction within the English/Arabic notification inbox.
- **Boundary:** Presentation only. Keep title text, category labels, timestamps, target links, unread state, and notification API behavior unchanged.
- **Checkout:** `codex/site-grade-d-arabic`, shared worktree with unrelated local changes; preserve them and `tmp/`.
- **Verification policy:** Add regression source but do not execute tests, lint, typecheck, build, browser walkthrough, diff checks, or validators until the bulk verification phase.

## Current behavior and gap

The Site command center localizes notification categories and formats times by dashboard locale. It renders `notification.title` directly inside the Arabic RTL page, however. Titles can be Contractor-authored activity/subject text, drawing names, meeting action text, or fixed English system messages. Translating or rewriting them without a stable message key would corrupt authored content; the UI should isolate the exact source string and let the browser choose its natural direction.

## Exact acceptance criteria

1. The notification title is rendered unchanged inside `<bdi dir="auto">` so Arabic, English, mixed text, and identifiers flow in their natural direction.
2. Category, read/unread state, date formatting, card link, filtering, and unread indicator behavior remain unchanged.
3. Add an unrun source regression that checks bidi isolation and confirms the title is not transformed or replaced.
4. No API, data model, database, authorization, notification event, seed, credential, or workflow behavior changes are made. W-05/PL-16 remain open pending their full criteria and owner acceptance.

## Synthetic data and local acceptance identity

- **Notification records:** `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` contains synthetic Site notification lifecycle and inbox fixtures; `apps/web/scripts/site-command-center.test.mjs` contains current inbox source-boundary assertions.
- **Browser identities:** `preview.consultant@example.test` and `preview.contractor@example.test` are synthetic Site roles provisioned by `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php` and listed in `apps/web/src/server/auth/preview-login.mjs`. Their password is held only in ignored local environment configuration (`SITE_PREVIEW_PASSWORD` / configured local preview login secret); never read, print, store, or commit its value.
- **Browser data limitation:** Site notification walkthrough must use authorized synthetic records and a currently accessible Site Contract. Do not bypass the current handover/activation gate or create signatures.

## Dependencies and owned files

- Notification inbox UI: `apps/web/src/app/(main)/dashboard/site/site-command-center.tsx`.
- Regression source: `apps/web/scripts/site-notification-title-bidi.test.mjs`.
- This spec/checklist and the Site checkpoint in `specs/008-site-contracts/verification.md`.
- Locale/category dictionaries and notification API are read-only dependencies.

## Deferred bulk verification

- [ ] Run the focused regression with the deferred Site/Web checks.
- [ ] Run applicable Web lint, typecheck, and build in the bulk pass.
- [ ] Walk English and Arabic notification titles containing Arabic, English, mixed text, and technical identifiers using synthetic inbox records.
- [ ] Confirm title source text, filtering, unread actions, links, and locale-formatted dates remain unchanged.

Keep W-05 and PL-16 open until their complete acceptance and owner review.
