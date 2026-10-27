# Task 034 — Verification checkpoint

**Status:** local implementation ready for owner review; not accepted or Done.

## Implemented

- Added a server-side BFF read of the existing permitted-project detail API, reusing the current opaque-session lookup, credential rotation, and single 401 retry.
- Validates the requested UUID and only accepts the contract's ID, non-empty label, and positive record version; extra API fields never reach the page.
- Added a project overview page and linked it from the project list. It links to the Design register and clearly indicates other phase workspaces are not yet connected.
- No API or project business behavior changed.

## Checks

- Frontend foundation tests: 18/18 passed.
- Next.js typecheck: passed.
- Next.js build: passed; `/dashboard/projects/[projectId]` is dynamic server-rendered.
- Biome passed for changed UI/data/test files. `bff.ts` still reports the existing `server-only` marker import as an undeclared dependency.
- `git diff --check`: passed.

No signed-in browser/API test was possible: the current workcopy has no local `.env.local` or `apps/api/.env`, and there is no seeded MySQL data.

## Limits and next

- This is a read-only overview using the existing narrow ProjectReadReference fields. It does not imply that other phase workflows are implemented.
- The Design drawing list operation remains a proposed addition pending owner review. Its page shows metadata only, not revisions or files.
- Next meaningful Design action requires exact-version evidence records and a configured evidence ingestion source; provider setup remains unresolved. Continue with independent shared/runtime work without faking document availability.
