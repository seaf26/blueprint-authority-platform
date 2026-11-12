# Verification evidence

## Scope

The revision-history dashboard and its server-side command path for the existing Design sign-off and CEO decision APIs. This checkpoint adds a read route; the existing command rules and migrations are unchanged.

## Pending Owner CEO queue coding checkpoint — 2026-11-12

- Added a project-scoped `GET /api/v1/projects/{projectId}/design/revision-decision-queue` read route. It returns pending exact revisions only when the current project/discipline has a CEO approve or reject grant and a persisted technical sign-off matches the revision's business and concurrency versions.
- Added a read-only queue page linked from the Design workspace. Each entry links to its exact drawing revision history. Decision controls use returned current-grant capabilities; existing command APIs continue to enforce exact revision, version, sign-off, and separation-of-duties.
- Updated phase and aggregate OpenAPI, response schema, route inventory, and source regression cases. The queue projection does not expose FileVersion/storage metadata or file bytes and does not add grants, notifications, freeze behavior, or new decision rules.
- No tests, lint/static checks, typecheck, build, database, or browser checks were run. PHP and JavaScript/TypeScript parser syntax checks plus `git diff --check` passed. Keep D-05 and acceptance open pending the coordinated bulk pass and independent review.

## Test-first evidence

- Added revision-state and exact-revision command tests before implementing the BFF route and dashboard controls. Initial run failed because the decision adapter and UI route were absent.
- Added fail-closed tests for decided revisions without an exact evidence version and for mismatched returned business versions. Both initially failed; the adapter now rejects those malformed responses.

## Checks passed

- `cd apps/api && php artisan test tests/Feature/Design/DesignTransmittalTest.php --filter='signoff|distinct_owner_ceo|owner_ceo_rejection|technical_signer'` — 5 tests, 67 assertions, passed using the configured test database.
- `cd apps/web && PATH="/opt/homebrew/opt/node@22/bin:$PATH" npm run test:foundation` — 113 tests, passed.
- Changed-file Biome check — 9 files checked, passed.
- `cd apps/web && PATH="/opt/homebrew/opt/node@22/bin:$PATH" npm run typecheck` — passed.
- `cd apps/web && PATH="/opt/homebrew/opt/node@22/bin:$PATH" npm run build` — passed; Next.js 16.4.2 compiled the new BFF route and dashboard page.
- `git diff --check` — passed.

## Limits

- No authenticated browser session was used for an end-to-end decision.
- The API tests cover the existing Design decision authority; they do not complete the broader Design workflow or prove Owner acceptance.
- User end review remains pending. No story is marked Done; no commit, push, merge, deployment, external notification, or payment occurred.

## Current Web gate recheck — 2026-10-27

- Node 22.23.2 `npm run test:foundation` — passed, 116/116.
- `npm run typecheck` — passed.
- `npm run build` — passed; Next.js compiled 51 static pages and all dynamic API/dashboard routes.
- `npm run lint` — exit 0 across 427 files; 13 warnings and 610 informational Tailwind class-order diagnostics remain in the upstream template and current worktree.
- The local dashboard tab is reachable, but the existing local account credentials are not available for an authenticated UI walkthrough. No credentials were guessed and no account was changed. Browser acceptance remains open; no story is marked Done.

## Local sign-in preparation — 2026-10-27

- Added a local-only email/password login `blueprint.demo@example.test` to `blueprint_authority_platform_local` at the user's earlier request for a seed account. Credential hash verification passed; the email is verified.
- The login identity has **no customer-account link, company, project or scoped grants**. Signing in can verify the dashboard session, but it must not reveal project data or permit business actions.
- `http://127.0.0.1:18082/auth/v2/login` returned HTTP 200; `http://127.0.0.1:18080/api/v1/health` returned HTTP 200.
- The BFF sign-in endpoint accepted the demo credentials from `http://localhost:18082` (HTTP 200). The same-origin guard correctly rejected a request using the mismatched `127.0.0.1` origin (HTTP 403); use the `localhost` URL for the browser walkthrough.
- No authenticated browser walkthrough was performed. It remains open; no story is marked Done.

## Authenticated local dashboard smoke — 2026-10-27

- Added a synthetic active Client company and customer-account link for the local demo user after the unlinked account correctly reached the Unauthorized page. The account received zero scoped grants and no project membership.
- Signed in through the local Next.js login page at `http://localhost:18082/auth/v2/login`; the BFF returned a session and the dashboard loaded successfully at `/dashboard/default`.
- The authenticated Projects screen showed its empty-access state: no projects available. This confirms the dashboard does not grant project access from login or company membership alone.
- This is a login/empty-state smoke check, not the required end-to-end Design workflow against a synthetic project. W-02, D-05 and G1 remain open; no story is marked Done.
