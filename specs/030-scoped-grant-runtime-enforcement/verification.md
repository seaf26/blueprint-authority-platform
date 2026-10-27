# Scoped grant runtime enforcement — verification

## State

Implemented in the existing local review copy on `feature/dashboard-login-action-gates` at working-tree base `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. The checkout had extensive unrelated uncommitted implementation work before this slice; it was preserved. No commit, push, merge, deployment, or provider activity was performed. The slice remains pending owner review and is not acceptance of PL-01 or any source story.

Grant issuance now requires explicit context and restrictions, validates the approved v2 and Design v3 structures, and persists them in the existing grant transaction. Runtime authorization validates stored shapes and evaluates all dimensions against one current grant. Project record state comes from the Projects read reference and cannot be supplied through `CurrentCustomerAuthority`. Design mutations provide the relevant discipline context; dependency responsibility checks cover both involved disciplines.

## Evidence

| Check | Result |
| --- | --- |
| Focused Identity/Design authorization tests | 52 tests, 233 assertions passed |
| Full API PHPUnit suite | 113 tests, 417 assertions passed |
| PHPStan | Passed, 0 errors |
| Pint format check | Passed |
| Contract validation | Passed for foundation, access delegation, company verification/recovery, notifications, first administrator, sessions/protected administration, Identity/Projects, Design grant vocabulary, APIs, workflows, every phase, Communications, and the five-phase integration fixture |
| Contract test suite | 359 tests passed |
| `git diff --check` | Passed |

API feature tests use SQLite. MySQL behavior and the grant migration were not verified against a MySQL service in this environment. The remaining project-wide uncommitted state was preserved and not attributed to this slice.

## Enforced behavior

- Grant context/restrictions are explicit inputs; no broad defaults are added.
- v2 requires exactly `phases`, `disciplines`, and `recordStates`; v3 requires exactly Design phase, a nonempty unique list of approved Design disciplines, and record-state restrictions.
- Invalid nested, non-string, duplicate, unknown, or mixed wildcard values are rejected before persistence.
- Stored grant shape is revalidated at authorization time; malformed or legacy rows fail closed.
- A permission, scope, company, phase, discipline, Design discipline, and record-state condition must all match the same active grant. Separate grants cannot be combined.
- Missing selectors require the corresponding `ALL_*` grant restriction. Project record state is read server-side; callers cannot override it.
- Drawing registration, Design lead assignment, and Design dependency actions provide server-known Design discipline selectors. A dependency assignee must be permitted to read both involved disciplines in one grant.
- Existing role, appointment, project, and company checks remain in place.

## Remaining limits

- Owner review is pending; do not mark the overall shared foundation or source stories complete.
- MySQL-backed migration and concurrency verification remains outstanding.
- This does not add grant-issuance HTTP endpoints, identity approval flows, or dashboard integration.
- Lifecycle codes still come from owning records; unresolved business choices remain outside this slice.
