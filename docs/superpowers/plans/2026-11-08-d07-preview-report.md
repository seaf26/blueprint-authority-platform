# D-07 preview-state checkpoint

## Scope

- **Task contribution:** D-07 / BA-D19 exact revision evidence presentation.
- **Bounded gap:** The existing exact-revision preview treated a temporarily unavailable evidence source and a lost/inaccessible request as the same generic error. That made the safe unavailable state unclear even though the API exposes a non-disclosing `503` response.
- **Boundary:** No API, authorization, storage, CAD-provider, conversion, signature, status-transition, or evidence-byte behavior changed.

## Implemented behavior

- The exact revision preview now maps an upstream same-origin `503` to a localized temporary-unavailable panel.
- It maps `401`, `403`, and `404` to one neutral localized access-changed panel. The copy does not reveal whether the revision exists, which policy denied it, or any file/storage metadata.
- Unsupported files remain on the existing bounded parser path. PDF, permitted image formats, and strict text behavior are unchanged.
- The preview continues to use only the `{projectId, drawingId, revisionId}` route tuple, current same-origin session, and private no-store stream.

## Changed files

- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-preview.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/design-revision-evidence-preview.test.mjs`

## Regression coverage

The focused source regression now asserts the explicit `503` unavailable mapping, the neutral grouped `401`/`403`/`404` mapping, and English/Arabic copy. It was added but not executed during this code-first batch.

## Checks run

- `node --check apps/web/scripts/design-revision-evidence-preview.test.mjs`
- `git diff --check --` the three changed Web paths and this report

No test suite, lint, typecheck, build, API, database, seed, browser, contract, or Notion check was run.

## Remaining acceptance

- D-07/BA-D19 remains open. CAD conversion/provider behavior, same-source PDF fallback availability, broader viewer policy, and the authenticated English/Arabic browser walkthrough remain outside this checkpoint.
- The bulk phase must execute the source regression, web checks, and a seeded authenticated walkthrough before task status is reconsidered.
