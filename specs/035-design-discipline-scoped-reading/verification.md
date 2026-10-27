# Task 035 — Verification checkpoint

**Status:** local implementation ready for owner review; not accepted or Done.

## Implemented

- Design read authority is evaluated per canonical discipline using the existing `design.workspace.read` permission, Design phase scope, and active appointment check.
- Catalog, configured-discipline register, and drawing metadata reads only include disciplines visible to the current account. Dependency records require visibility of both the upstream and blocked disciplines.
- Dashboard project filters pass the existing `phase=Design&design_discipline=...` selectors to the server-side API request, retain them through pagination and project navigation, and fail closed for malformed selectors.
- No new permission vocabulary or workflow behavior was introduced. Writes retain their existing exact permission and assignment checks.

## Checks

- Full API suite: 118/118 passed, 442 assertions.
- Focused Design regression tests: 2/2 passed, 12 assertions.
- PHPStan: passed.
- Pint format check: passed.
- Frontend foundation suite: 18/18 passed.
- Next.js typecheck and build: passed.
- Biome passed for changed UI/data/test files. `bff.ts` continues to report the existing `server-only` marker import as an undeclared dependency when included in the check.
- Design contract validator and `git diff --check`: passed.

No signed-in browser/API test was possible: this workcopy has no local `.env.local` or `apps/api/.env`, and no seeded MySQL data.

## Limits and next

- The API drawing-list operation remains a proposed addition pending owner review; this checkpoint does not claim it is part of the approved Design API contract.
- The UI filter is a scope selector; the API remains the authority for all returned data.
- Next: owner review this scope fix, then proceed to the next agreed Design source dependency. Do not treat a visible page as proof of an accepted workflow.
