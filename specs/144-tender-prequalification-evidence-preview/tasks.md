# Task ledger — Tender prequalification evidence preview

- [x] Record the current download-only dossier, exact authorized source route, synthetic data sources, local login path, scope, and deferred verification before implementation.
- [x] Generalize the existing bounded Tender file preview component to accept an exact same-origin route while preserving issued-package behavior.
- [x] Add preview and download controls for each selected prequalification evidence FileVersion.
- [x] Add localized EN/AR copy and preserve RTL and user-content direction.
- [x] Extend Web regression sources for exact prequalification route and boundary behavior; do not execute them in this coding phase.
- [x] Complete independent source-only review; one shared-parser buffering gap was fixed and independently confirmed. Keep all checks and authenticated browser states for the later bulk-verification phase.

Parent Tender/W-04 acceptance and all tracker status changes remain open.

## Coding checkpoint — 2026-11-07

- Generalized the existing Tender private preview to accept a same-origin `/api/tenders/` BFF path; issued package/addendum previews keep their original exact-file route.
- The selected prequalification dossier now previews the exact submitted evidence version using its existing authenticated download route, with the same bounded PDF/image/text parser and a separate download fallback.
- Added English/Arabic preview states and evidence-kind labels. No API, permission, database, seed, or Tender state changes were made.
- Independent source-only review found an unbounded `arrayBuffer()` fallback for a response with no stream body. The shared parser now rejects a bodyless response without reading it; a regression source was added and remains unexecuted.
- Extended the existing preview source regression. It has not been run; no tests or other checks were executed in this coding phase. Independent review confirmed the parser correction; all bulk verification remains pending.
