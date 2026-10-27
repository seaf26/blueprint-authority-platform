# Tasks

- [x] Add typed session-bound BFF read for active Tender work fields.
- [x] Add typed session-bound BFF submit for package publication and translate API outcomes without losing blockers.
- [x] Add same-origin, CSRF-protected publication BFF route with strict allowlist validation and idempotency key.
- [x] Add project Tender creation form with active work-field selection and Owner-supplied exact version IDs/terms.
- [x] Link creation from the permitted project overview and show API publication result or gate blockers.
- [x] Test success, guard blockers, malformed projected fields, invalid project/input and session handling; existing MySQL Tender tests cover server-side authority, freeze, active field and exact-version gates.
- [x] Run web lint, typecheck, production build, full API suite and relevant contract checks.
- [x] Update task evidence. Keep the slice in progress until owner review; do not mark stories Done from the screen alone.
- [x] Add a project-scoped document register page and Tender picker that shows each current document's title, version, and filename; submit only the exact selected FileVersion IDs to the API.
- [ ] Add section-scope UI and work-field/catalog administration only after its authority and catalog values are established.
- [ ] Owner review of the exact full-scope workflow before closing T-01 or BA-T01.

## Still open

- The browser does not receive storage keys, checksums, or object-version data. The API revalidates project ownership and current registered versions before publication.
- No authoritative work-field catalog values, catalog administrator role, project-field criteria content, or pass threshold have been supplied.
- Sealed bids, restricted package file access, addenda, opening minutes, award and LOA work remain separate Tender slices.

## Register picker checkpoint (2026-10-26)

- MySQL `ProjectDocumentRegisterTest`: 6/6 passed, 50 assertions. This covers project-scoped authority, exact-version registration, append-only revisions, idempotent upload, private metadata omission, and denial without a current Tender grant.
- Web `dashboard-data.test.mjs`: 61/61 passed. This includes the session-bound project-document read/upload adapters and Tender work-field/publication adapter checks.
- Source inspection confirmed the project page links to a dedicated document register, while Tender publication displays current BOQ/specification/conditions choices with title, version, and filename. This does not verify the full dashboard-to-MySQL journey or close T-01/BA-T01.

## Current evidence (2026-10-26)

- Full MySQL API suite: 241 tests, 1,503 assertions passed.
- Tender publication/evaluator focused API checks: 17 tests, 146 assertions passed.
- Web foundation suite on Node 22: 49/49 passed; this includes the dashboard data suite (39/39).
- `npm run lint` on Node 22: passed with 17 warnings and 611 informational diagnostics across the adopted UI codebase.
- `npm run typecheck` and `npm run build` on Node 22: passed; build includes `/dashboard/projects/[projectId]/tenders/new` and its publish BFF route.
- Contract suite: 363/365 passed. Two accepted PL-01 source-snapshot/pin tests fail because EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12 refer to public operation snapshots that do not match current OpenAPI. Pins were preserved.
- The UI sends exact version IDs to the API. It does not list controlled evidence or prove IDs valid before submission; API success is required before displaying Published.
