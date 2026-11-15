# D-03/D-07 — side-by-side drawing revision preview

## Scope

Let an authorized Design reviewer open two attached drawing revisions side by side from the revision history page. This supports visual comparison of exact source files while preserving the existing private preview and access checks.

## Source and boundaries

- Candidate revisions come only from the current server-projected revision list and must have an attached FileVersion.
- Each preview request uses the existing exact `{projectId, drawingId, revisionId}` same-origin route. The UI never submits a caller-selected FileVersion ID, URL, storage object ID, or storage locator.
- Each file is parsed through the existing bounded private-file preview. Current permissions are rechecked independently for each request. Unsupported CAD/DWG formats retain the existing unavailable guidance.
- Comparison is a responsive two-column presentation, not a markup overlay or automated geometry diff. Revision status remains the exact status already projected for each revision.
- Two panels in the same comparison group may remain open together; opening a preview outside the group closes prior previews as before. Abort, stale-response, bounded body, and object-URL cleanup rules remain in force.
- No API, permission, storage, workflow, or business decision changed.

## Transmittal preview access-state checkpoint — 2026-11-15

The exact transmittal file preview now presents a distinct localized access-changed state for 401/403/404 responses. Those denials remain fail-closed and continue using the same exact transmittal/FileVersion route; transport or malformed-response failures retain the retryable generic error state. No file metadata or denial details are displayed. The English/Arabic source regression was added but not run; bulk checks and authenticated role walkthrough remain deferred. D-03/D-07/W-05 remain open.

## Localization and regression coverage

- The selection controls, empty state, and title are localized in English and Arabic; the comparison inherits the page locale and RTL direction.
- The deferred web regression covers use of exact revision IDs, eligibility only for attached evidence, side-by-side layout, comparison preview grouping, and bilingual text.
- No tests, lint, typecheck, build, or browser walkthrough were run during this coding batch. D-03/D-07/W-05 remain open pending the coordinated verification and authenticated bilingual review.
