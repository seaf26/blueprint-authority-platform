# Verification — Design comment inbox and dashboard

**Status:** Ready for Seaf's review; not marked Done.
**Environment:** Local workcopy on `feature/dashboard-login-action-gates`, based on `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. All work remains uncommitted. Existing checkout changes were preserved.

## Implemented

- Added a project-scoped comment inbox API. Results are restricted to current Design discipline access or a current assigned-reviewer/assigned-engineer relationship. Assignment readers receive only the action-specific fields they need.
- Added assigned Engineer detail access with current response authority, without requiring broad workspace-read permission.
- Added exact, same-project/drawing/discipline correction revision candidates for a directly assigned Engineer. The API checks the attached immutable FileVersion through the Controlled Evidence boundary and returns no storage locator.
- Added a server-loaded dashboard inbox, detail/history view, and action forms. Browser mutations use the same-origin/CSRF boundary and server-held credentials; the API rechecks current authority.
- Updated the Design OpenAPI/schema/fixture contracts. The new inbox schema is self-contained so Redocly can lint and bundle it.

## Checks

| Check | Result |
| --- | --- |
| `composer test` (`apps/api`) | Passed: 151 tests, 857 assertions |
| Focused assigned-comment API test | Passed: 1 test, 92 assertions |
| `composer analyse` (`apps/api`) | Passed: PHPStan 0 errors |
| `composer format:check` (`apps/api`) | Passed |
| Contract test suite on Node 22.23.2 | Passed: 360 tests |
| Contract validator on Node 22.23.2 | Passed: foundation, access, identity/project, every phase, communications, and all-five integration |
| OpenAPI lint on Node 22.23.2 | Passed: 9 public contract documents |
| `npm run test:foundation` (`apps/web`) | Passed: 30 tests |
| `npm run typecheck` (`apps/web`) | Passed |
| `npm run build` (`apps/web`) | Passed; includes comment inbox, detail and mutation routes |
| Focused Biome check on 8 changed web files | Passed, no diagnostics |
| `npm run lint` (`apps/web`) | Exit 0; reports existing template-wide class-order infos/warnings outside this slice |
| `git diff --check` | Passed |

## Still unverified

- API feature tests use SQLite (`phpunit.xml`); no MySQL concurrency/integration run was performed.
- No authenticated browser/API smoke run was performed, so this evidence does not establish a live account or live project data.
- The existing local server on `127.0.0.1:18082` is not evidence that this workflow is authenticated or connected to a seeded MySQL database.
- The broader Design parent tasks, including Owner receipt dependency, coordination blockers, evidence export, and Design gate acceptance, remain open. Do not mark those tasks done from this slice.

## Review and next step

Review the local inbox/detail/actions and the linked API contract. After your review, continue the remaining Design dependencies and then the next phase work. No commit, push, merge, deployment, provider activation, or real payment was performed.
