# Account settings dashboard checkpoint

## Approved scope

The dashboard account route presents the authenticated company account identity, the dashboard preferences that already persist locally, and the supported current-browser sign-out action. It does not add profile editing, identity management, role/grant changes, preview credentials, or a new identity API.

## Paths changed

- `apps/web/src/app/(main)/dashboard/account/page.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/account-settings.test.mjs`
- `docs/superpowers/plans/2026-11-08-account-settings-report.md`

## Supported controls

- Current account identity is read from the existing authenticated `currentCustomer` projection and displays the account label and company ID. Account labels use bidi isolation and the company ID remains LTR.
- Language continues to use the existing `ba_locale` server-action cookie mechanism.
- Appearance and layout continue to use the existing dashboard preference store and its client-cookie persistence.
- Sign-out continues to call the existing CSRF-protected `POST /api/auth/logout` route and returns the browser to sign-in after success.

## Unavailable control and identity boundary

Password changes are explicitly unavailable on this page in English and Arabic. The page renders no password inputs, collects no credential values, and does not call the password-change route. A password-change identity API and its account contract still need an explicit decision before this control can be enabled. The existing identity, grant, role, preview-login, and password-route implementation were not modified by this scoped dashboard UI checkpoint.

## Focused coverage

Added `apps/web/scripts/account-settings.test.mjs`. It checks that the account page uses the authenticated identity projection, preserves EN/AR direction handling, exposes existing language/layout/sign-out controls, excludes the password form and password collection, and keeps the CSRF-protected logout request.

The requested test suite, build, lint, and browser walkthrough were not run.

## Syntax and hygiene checks

- `node --check apps/web/scripts/account-settings.test.mjs`
- Path-scoped `git diff --check` for the tracked account page and locale dictionary
- Whitespace scan of the added report and test file

No database commands, migration commands, external effects, Git commit/push/merge/deploy, or Notion/journal changes were performed. This checkpoint does not claim broader W acceptance is complete.
