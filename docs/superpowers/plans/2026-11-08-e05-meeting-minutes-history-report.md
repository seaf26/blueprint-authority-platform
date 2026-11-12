# E-05 Site meeting-minutes history UI checkpoint

**Task:** E-05 / BA-E13 supporting dashboard acceptance slice  
**Date:** 2026-11-08  
**Scope:** Render the existing contract-scoped meeting-history result honestly in the dashboard. No API, policy, workflow, or business-data changes.

## Finding before change

The scoped Site collection already exists end to end: it authorizes the current Contract scope, uses the session-bound history BFF, returns a safe documented history projection, and reopens only the returned meeting reference. The dashboard, however, represented all non-ready results as an empty history. A loading request, an unavailable source, and a concealed access change could therefore appear as “no saved meeting minutes.”

## Changes

- Added explicit `loading`, `ready`, `inaccessible`, and `unavailable` state for the existing history request in `site-meeting-minutes.tsx`.
- Rendered separate neutral status text for loading, unavailable-in-current-scope, and temporary load failure; render the empty state only after a successful empty response.
- Added English and Arabic localized copy for those three statuses.
- Extended the existing source regression to require the localized keys and the status/HTTP classification paths.

The page continues to request the same session-bound BFF endpoint. It adds no action, evidence, participant, owner, storage, signature, notification, payment, or Contract behavior.

## Changed files

- `apps/web/src/app/(main)/dashboard/site/site-meeting-minutes.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/site-meeting-minutes-routes.test.mjs`
- `docs/superpowers/plans/2026-11-08-e05-meeting-minutes-history-report.md`

## Checks performed

- `node --check apps/web/scripts/site-meeting-minutes-routes.test.mjs` — passed.
- `git diff --check -- <the three changed source paths>` — passed.

Per the approved coding-first sequence, no source regression, lint, typecheck, build, API/MySQL, seed, browser, OpenAPI, or contract-validation command was run.

## Remaining acceptance

E-05/BA-E13 remains open. It still requires the deferred isolated-MySQL lifecycle/authorization checks, contract/OpenAPI validation, web lint/typecheck/build, authenticated English/Arabic walkthrough, broader Site integration evidence, independent review, and final acceptance. This checkpoint does not alter the existing signature, financial, notification, or payment boundaries.
