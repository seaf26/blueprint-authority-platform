# Design transmittal draft-retry report

## Task brief

- **Task ID:** D-03 — Numbered transmittal, Owner receipt, assignment, and configured review SLA
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`
- **Branch:** `feature/blueprint-completion`
- **Scope:** Restore an already-created Design transmittal draft when the browser retries the same create command after an idempotent API replay.
- **Required contracts:** Live Notion D-03 criterion; `specs/044-design-transmittal-issue`, `specs/045-design-transmittal-receipt`, `specs/046-design-receipt-dashboard`, `specs/124-design-transmittal-dashboard-ui`, `specs/168-d03-current-transmittal-authorization`, and the existing Design OpenAPI contract.
- **Next dependency:** The scheduled bulk verification and Owner review; review-SLA duration/calendar remain outside this change.

## Changed paths

- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/src/server/auth/dashboard-data.d.mts`
- `apps/web/src/app/api/design/projects/[projectId]/transmittals/route.ts`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/transmittal-composer.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/design-transmittal-localization.test.mjs`
- `docs/superpowers/plans/2026-11-08-design-transmittal-retry-report.md`

## Behavior

- The existing API remains authoritative and unchanged. A fresh create stays `201 created`; an authorized same-command replay from the API (`200`) is now represented by the web adapter as `replayed` and remains `200` through the same-origin BFF.
- The composer accepts both `created` and `replayed` draft results only after its existing exact project, revision-list, file-version, and record-version shape checks pass. It restores the returned transmittal ID, selected revision IDs, cover-letter reference, and record version without creating a second draft or incrementing a version.
- English and Arabic feedback now distinguish a restored existing draft from a newly created one.
- Current-session handling, project scope, actor authorization, command ID, API validation, and server-side idempotency remain unchanged.

## Regression coverage

- Extended `apps/web/scripts/design-transmittal-localization.test.mjs` with a focused replay case. It verifies the adapter forwards the same project, command ID, selected revision IDs, and current-session token once; maps an API `200` draft result to `replayed`; and asserts the BFF/composer preserve the replay status and restore path.
- **Syntax/diff hygiene run:** `node --check apps/web/src/server/auth/dashboard-data.mjs && node --check apps/web/scripts/design-transmittal-localization.test.mjs` passed; `git diff --check -- apps/web/src/server/auth/dashboard-data.mjs apps/web/src/server/auth/dashboard-data.d.mts apps/web/src/lib/i18n/dashboard-locale.ts` passed.
- **Not run:** focused test, foundation suite, lint, typecheck, build, API tests, contracts checks, browser walkthroughs, seeders, or database checks. These are deferred to the scheduled bulk verification.

## Remaining risks

- This is source-level coverage only until the deferred bulk pass exercises the same replay through the authenticated BFF against the disposable MySQL Design lifecycle.
- The response is intentionally limited to the API's existing saved create-command result. A stale/conflicting, unauthorized, malformed, or unavailable response still fails closed and is not restored by the composer.
- Review clocks, SLA configuration, notifications, approvals, and file/viewer behavior remain outside D-03 retry handling.
