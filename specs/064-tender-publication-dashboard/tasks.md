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
- [x] Add full-project or one-section scope to the publication dashboard using the API `scope.kind` and `section_refs` contract. Work-field/catalog management is implemented separately in specs 087 and 090; actual catalog values remain operator-supplied.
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

## Section-scope dashboard checkpoint (2026-10-28)

- The publication form now selects Full project or One section. A section uses one trimmed reference of at most 128 characters. The API and OpenAPI contract reject section scope with zero or multiple references.
- The session-bound BFF validates the exact scope object and forwards `kind` plus references; it keeps the full-project empty-reference rule and requires exactly one section reference. Idempotency includes scope because the complete publication payload is fingerprinted.
- Dashboard-data tests passed 104/104, the Web foundation suite passed 128/128, Next typecheck and production build passed, and targeted Biome lint passed for changed files. On DBngin MySQL database `blueprint_authority_goal_20261027`, the full API suite passed 427/427 tests (3,529 assertions); the focused section-scope regression was rerun against the final guard and passed 1/1 (7 assertions). Pint, PHPStan and OpenAPI lint passed.
- This connects the existing section-reference contract to the dashboard. It does **not** finish BA-T02: there is no authoritative section register or BOQ-line parser, and the current contract does not map each section to its own BOQ lines and document set. Do not claim full section isolation, package ranking/award handoff, or story acceptance from this UI alone. Define those missing source records before extending that behavior.
- The broad accepted-coverage validator remains red on pre-existing EV-TENDER / EV-CONTRACTS / EV-SITE / EV-PAYMENTS pin and locator findings; accepted pins were preserved. GitHub run 40620570486 web checks passed, contract checks failed on those findings, and the MySQL API job was still running at this checkpoint.
