# Permitted project list runtime — verification

## State

Implemented in the existing local review copy on `feature/dashboard-login-action-gates`; no commit, push, merge, deployment, or provider activity. The checkout already contained extensive uncommitted work before this slice; it was preserved.

This is a runtime implementation slice, not acceptance of PL-01, D-02, or any source story. It adds `GET /api/v1/projects`, stores grant context/restrictions as nullable JSON fields, filters candidate IDs from current direct `project.read` grants, validates one complete grant at a time, and returns a deterministic page with a signed opaque continuation cursor. Project detail now uses the same shared predicate and applies the accepted selectors and restrictions too.

## Evidence

| Check | Result |
| --- | --- |
| Focused `PermittedProjectListTest` | 6 tests, 46 assertions passed |
| Full API PHPUnit suite | 108 tests, 403 assertions passed |
| PHPStan | 0 errors |
| Pint | Passed |
| Contract fixture suite | 359/359 passed |
| Contract validation | Passed for foundation, access, identity/project, all phase contracts, communications, and integration fixture |
| Design contract validation | Passed |
| Five-phase integration validation | Passed |
| OpenAPI lint | Passed with one pre-existing health-endpoint 4xx warning; Node 20 deprecation notice |
| `git diff --check` | Passed |

The API feature tests use the repository's SQLite test configuration. MySQL runtime behavior was not verified. Docker is unavailable in this environment.

## Enforced behavior

- Customer bearer auth and an active mapped account are required; unmapped principals receive 403.
- Only current direct project-scoped grants containing `project.read` produce candidates. Company, tender, and contract grants do not discover projects.
- A returned item must match a single active grant with the user's current company, required phase/discipline/state restrictions, and project scope. Separate grants cannot combine restrictions.
- Project status is read from the project record and is never a request selector.
- Design v3 reads require `phase=Design` plus one exact `design_discipline`. Cross-company Design access also requires an active matching appointment; Owner access uses the project owner-company relationship.
- Results are ID ordered, de-duplicated, default to 25 and cap at 100. Cursors bind the user, selectors, and page size, and do not grant access; current grants are loaded again for every page.
- Only `id`, `label`, and `record_version` are returned for each project.

## Remaining limits

- Existing grants have `null` context/restrictions after migration and are intentionally omitted from list and detail reads until their approved scope data is explicitly present. The migration does not backfill broad authority.
- Grant issuance currently does not populate the new context/restriction columns. Its contract and runtime command still need a separate slice before newly issued scoped grants can appear here.
- Cross-company list/detail reads currently support the implemented Design appointment path. Other phase appointment sources and the lifecycle-to-record-state mapping remain unimplemented; unsupported contexts fail closed.
- Other business API actions still use the existing generic scoped-action policy, which does not yet consume the new context/restriction fields. Do not expose restricted grants to those actions until their phase/discipline context checks are implemented.
- No current-user/dashboard integration was added. No UI or route alone marks a task complete.

## Current worktree reconciliation — 2026-10-27

The preceding “Remaining limits” section records the state at the original permitted-project-list checkpoint and is superseded by later local work:

- Grant issuance, strict v2/Design v3 context and restriction persistence, and generic single-grant policy enforcement are implemented in `specs/030-scoped-grant-runtime-enforcement/`. Its verification records a later MySQL migration and scoped-access run (`19 tests / 80 assertions`) on `blueprint_authority_platform_test`; do not interpret the earlier limitations above as current code behavior.
- The dashboard uses the session-bound current-account and permitted-project readers. Their work is recorded in `specs/031-dashboard-permitted-projects/` and `specs/037-dashboard-current-account/`, with current frontend checks refreshed in `specs/073-pl01-evidence-reconciliation/verification.md` (`105/105` foundation tests, typecheck, and production build).
- This reconciliation does not accept PL-01, mark the source stories or these tasks Done, or replace a current real-MySQL rerun. The present DBngin service is live, but the application account is denied access to `blueprint_authority_goal_20261027`; no schema or privilege change was made. Owner end review and current MySQL verification remain open.
