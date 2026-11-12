# Site meeting minutes: mixed-direction text and identifier display

## Task identity and status

- **Task:** SITE-MEETING-MINUTES-BIDI-01; a W-05 presentation slice within E-05 / BA-E13.
- **Status:** Code complete; unverified. Owner acceptance remains open.
- **Checkout:** `codex/site-grade-d-arabic`, with extensive unrelated working-tree changes. Preserve all unrelated files and `tmp/`.
- **Change boundary:** Presentation only. Preserve the existing API operations, request fields, permission checks, exact record references, idempotency behavior, and workflow transitions.

## Current behavior and gap

`apps/web/src/app/(main)/dashboard/site/site-meeting-minutes.tsx` receives the active locale and already sets page `lang`/`dir`; both locale dictionaries already supply the workflow copy, and dates already use `Intl.DateTimeFormat` with `en-GB` or `ar-EG`.

The Site page uses RTL for Arabic, but several mixed-direction values currently inherit that direction: UUID-only input areas, account IDs interpolated into action details, and user-authored meeting type, agenda, decisions, and action titles. This can reorder UUID punctuation and make English or mixed-language text awkward to read in Arabic.

## Synthetic data and acceptance identities

- **Source regression data:** no database is required. `apps/web/scripts/site-meeting-minutes-routes.test.mjs` already reads the exact dashboard component and verifies both locale dictionaries and the existing BFF boundaries. The new regression is source-level and must not contain real account data.
- **API lifecycle records:** `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php` creates synthetic meeting minutes, action owners, exact completion evidence, revisions, and scoped grants. Tests authenticate with factory users and `Passport::actingAs`; no email/password is applicable.
- **Optional browser identities:** local preview accounts are `preview.consultant@example.test` and `preview.contractor@example.test`, provisioned by `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php`. The local login page's role buttons resolve credentials on the server. Passwords remain only in ignored environment configuration (`LOCAL_PREVIEW_LOGIN_PASSWORD` in `apps/web/.env.local`, matched to the applicable API preview password such as `SITE_PREVIEW_PASSWORD` in `apps/api/.env`); do not read, print, copy, or record their values.
- **Browser data limitation:** the existing Site preview Contract is intentionally locked and no valid current issued-minutes browser record is established. A browser walkthrough must wait for an already-authorized current Contract/minutes record; do not fabricate signatures or bypass handover/activation to make it viewable. The source regression and API fixture cover this UI-only change until then.

## Acceptance criteria

1. UUID-only values in attendee, issued-FileVersion, and required-signature fields render and edit in LTR context on both locales; identifiers shown in action details and other mixed content remain readable without changing the underlying IDs.
2. User-authored meeting type, agenda, decision, and action title values are rendered unchanged inside natural-direction (`dir="auto"`) boundaries.
3. Arabic page direction remains RTL, English remains LTR, and localized dictionary copy and locale-aware dates remain intact.
4. No user-entered content is translated, normalized, trimmed for display, or rewritten in the API payload beyond the existing submission behavior.
5. Request URLs, methods, headers, CSRF and idempotency handling, JSON field names, action visibility, and existing server-side authority checks do not change.
6. Add a focused source regression for bidi isolation and contract invariance. Do not execute it until the bulk-verification phase.
7. Do not add data, credentials, database schema, routes, permissions, notifications, signatures, payment effects, or legal conclusions. Keep W-05, E-05, and BA-E13 open pending full verification and Owner acceptance.

## Dependencies and files

- Existing bilingual messages and locale type: `apps/web/src/lib/i18n/dashboard-locale.ts`.
- Existing UI: `apps/web/src/app/(main)/dashboard/site/site-meeting-minutes.tsx`.
- Existing Site route and API contracts: no changes expected; reference `apps/web/scripts/site-meeting-minutes-routes.test.mjs` and `contracts/openapi/phases/site.yaml`.
- New regression source: `apps/web/scripts/site-meeting-minutes-bidi.test.mjs`.
- Task ledger: `specs/150-site-meeting-minutes-bidi/tasks.md`.

## Deferred verification

- [ ] Run the focused new source regression and existing meeting-minutes route regressions during the bulk phase.
- [ ] Run applicable Web Biome, typecheck, and production build checks with the other completed coding slices.
- [ ] Review the diff for unchanged API URLs, request bodies, headers, and action guards.
- [ ] If a current authorized synthetic meeting record is already available then, walk its rendered mixed Arabic/English/user-authored values in both locales without changing Site activation or signature data.
- [ ] Record exact outcomes in this spec and the Site checkpoint; no task status changes before Owner acceptance.
