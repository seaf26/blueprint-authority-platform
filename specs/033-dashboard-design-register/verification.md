# Task 033 — Verification checkpoint

**Status:** local implementation ready for owner review; not accepted or Done.

## Implemented

- Added server-side BFF access to the Design register endpoint using the current opaque session, server-held bearer token, refresh rotation, and one retry after 401.
- Validates the project ID and response shape, then exposes only allowlisted metadata to the server-rendered page.
- Added `/dashboard/projects/{projectId}/design` using the existing dashboard shell and shared components; it shows registration metadata plus empty, inaccessible, expired-session, and unavailable states.
- Added a link from each currently permitted project in the existing Projects page.

## Checks

- Frontend foundation tests: 16/16 passed.
- Next.js typecheck: passed.
- Next.js production build: passed; route generated as dynamic `/dashboard/projects/[projectId]/design`.
- Biome passed for changed UI/data/test files. Running it on `bff.ts` also reports the existing `server-only` marker import as an undeclared package dependency; the import was already present in that server-only module.
- `git diff --check`: passed.

No authenticated browser/API run was available because this workcopy has no local environment configuration or seeded MySQL data. The UI is therefore verified by types/build and the BFF parser/session tests, not by a live signed-in browser session.

## Limits and next

- The API list operation is a candidate awaiting owner review. The screen cannot claim acceptance of an approved Design story.
- No revision workflow, file upload, exact-version viewing, Autodesk connection, or CAD data exists in this slice.
- Next: implement Design revision records/commands once the authoritative evidence ingestion source is configured; meanwhile continue independent project and phase runtime gaps without inventing provider behavior.
