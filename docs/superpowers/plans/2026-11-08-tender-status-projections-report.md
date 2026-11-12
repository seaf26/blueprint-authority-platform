# T-07 Tender status projections checkpoint

Date: 2026-11-08

## Task and revision

- Task: T-07 role-scoped Tender status projections and Owner/Contractor dashboard views.
- Repository: `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`.
- Branch: `feature/blueprint-completion`.
- Current HEAD: `5470a1d`.
- Live tracker: T-07 is **Unverified**. Its current Done criterion is “Owner sees live package stage; Contractor sees only own status; amounts remain hidden before opening.” Recorded evidence is partial Contractor preview only; Owner stage and complete denied/empty/loading projections remain unaccepted.
- Plan boundary: this checkpoint does not complete T-07. T-02 through T-06 and PL-08, bulk verification, Owner review, and the listed browser walkthrough remain gates.

## Files inspected

- `specs/162-tender-status-read-workspace/spec.md`
- `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`
- `apps/api/app/Modules/Tender/Services/ReadTenderStatus.php`
- `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderStatusRepository.php`
- `apps/api/app/Modules/Tender/Http/Controllers/ReadTenderStatusController.php`
- `apps/api/tests/Feature/Tender/TenderStatusReadTest.php`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/status/page.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/status/loading.tsx`
- `apps/web/src/app/api/tenders/[tenderId]/status/route.ts`
- `apps/web/src/server/auth/bff.ts`
- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/src/server/auth/dashboard-data.d.mts`
- `apps/web/scripts/tender-status-workspace.test.mjs`
- Owner and Contractor entry pages under `apps/web/src/app/(main)/dashboard/tenders/`.

## Findings

- No concrete authorization or stale-package defect was identified in the reviewed status projection.
- The API resolves the current customer account, uses the package’s stored project and owner company to derive its exact tender scope, and checks `tender.status.read` with the role and package state. It does not accept a company or audience from the request.
- Contractor projection queries use the authenticated actor’s company ID. The repository limits the returned registration, qualification, bid status, clarifications, and acknowledgements to that company, and verifies current package/requirements/registration versions when deriving qualification. Addendum acknowledgements are checked against the addendum’s current business version.
- Owner-only counts and pending items are returned only in the Owner projection. The Contractor shape has no counts or deadlines. No bid document, financial amount, price, storage pin, or sealed-envelope identifier is returned by this status view.
- Invalid or missing required deadline/source facts return `unavailable`; denied requests and unavailable projections contain no partial status data. Unknown package IDs are concealed as 404.
- The page branches on the server-derived audience, localizes English/Arabic copy, sets RTL for Arabic, and presents no-registration/no-acknowledgement/no-clarification empty states. The session-bound BFF route disables caching and preserves unauthenticated, denied, inaccessible, and unavailable outcomes.
- Financial contents, official opening, rankings, recommendations, award, and LOA are not exposed or enabled by this status projection. This checkpoint did not re-verify separate Tender workflows.
- Browser preview was unavailable: the presumed Herd preview returned Herd’s no-site page, and no local web listener was running. No Herd or application service was started.

## Change in this checkpoint

Tests only; no implementation files were changed by this checkpoint.

Added one focused feature-test case in `apps/api/tests/Feature/Tender/TenderStatusReadTest.php` covering a different Contractor company and an expired grant. Both cases assert a 403 response with no audience projection.

Pre-existing changes in this shared worktree were preserved. No cleanup, reset, stash, or broad formatting was performed.

## Checks and results

- `php -l apps/api/tests/Feature/Tender/TenderStatusReadTest.php` — passed.
- `node --check apps/web/scripts/tender-status-workspace.test.mjs` — passed (syntax only).
- `apps/web/node_modules/.bin/tsc --noEmit --pretty false -p apps/web/tsconfig.json` — passed.
- Scoped `git diff --check` for tracked Tender/status and contract changes — passed. The feature-test source and this report are untracked in the preserved worktree; `git diff --no-index --check /dev/null <file>` emitted no whitespace diagnostics for either file (Git returned its normal “files differ” status 1).
- API feature tests, Web regression tests, contracts, build, and browser walkthrough were not run.

## Remaining gates

- Run the new API regression with the deferred serial isolated-MySQL suite; add/verify missing-source and full role/denial cases in the bulk pass.
- Run Tender OpenAPI, route-inventory, fixture, and aggregate contract checks without refreshing unrelated evidence pins.
- Run the focused Web regressions and planned lint/build checks.
- Complete authenticated Owner and Contractor browser walkthroughs in English and Arabic, including denied, empty, loading, and unavailable states.
- Complete T-02–T-06 and PL-08 dependencies and obtain Owner review of the exact result. Keep T-07 open until all acceptance criteria pass.
