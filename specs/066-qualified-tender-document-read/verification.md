# Qualified Tender document read — verification

Status: API reference-read slice implemented locally; pending Owner review. No story is marked Done.

## Implemented

- `GET /api/v1/tenders/{tenderId}/documents` is authenticated and uses a dedicated read permission and Contractor Estimator role.
- Service requires current company authority, exact Tender grant, registered state, published package, and latest submitted Pass bound to the same package and registration business versions.
- Each required prequalification item is checked against the current configured kind, allowed media type, immutable FileVersion metadata, correct project/company/Tender/registration scope, original lifecycle, expiry, submitted attempt pin, and evaluator decision evidence.
- Returns exact issued package version IDs and sanitized drawing source selectors joined to the five immutable Design freeze snapshots. No file locator, checksum, rival evidence, or company identifiers are returned.
- MySQL feature tests: 2/2 passed, 21 assertions, including qualified reads with five pinned drawings, omission of private locator/checksum/company fields, and revoked-grant concealment.
- OpenAPI `documents.minItems` is 3: BOQ, conditions, and specifications are mandatory, while frozen drawings are included when present.
- The route returns the standard success/error envelope with correlation ID and read timestamp.
- `GET /api/v1/tenders/{tenderId}/documents/{fileVersionId}/download` streams only a version in the current authorized package reference list. The adapter re-hashes private local bytes before opening them, sets attachment/no-store/nosniff headers, and appends immutable `started` and `completed` audit events with exact user, customer account, company, Tender, package version, FileVersion and bytes sent.
- MySQL feature tests: 4/4 passed, 30 assertions, including qualified read with five pinned drawings, omission of private locator/checksum/company fields, revoked-grant concealment, exact pinned download with byte and audit assertions, and denial of a private but unpinned version without an audit event.

## Evidence

- Focused MySQL issued-documents/addenda check: `TenderIssuedDocumentsReadTest` — 12 tests, 114 assertions passed. It covers exact issued addendum versions, company-specific acknowledgement state, idempotent acknowledgement, sealed-bid blocking until each issued addendum is acknowledged, and download of the exact changed version.
- PHP Pint focused check passed.
- Full MySQL API suite: 252/252 passed, 1,587 assertions; PHPStan passed with zero errors.
- OpenAPI lint passed all 9 contract documents. Five existing warnings remain (four Tender rules and the foundation health route); no new lint failure.
- Phase integration validation passed.
- Full contracts suite: 363/365 passed. The two known accepted PL-01 coverage-pin failures remain unchanged (EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12).
- `git diff --check` passed. PHP syntax checks passed for the new service, controller, repository and feature test.
- No deployment, push, or merge performed.

## Open

- Storage provider configuration for production remains unconfigured; current streaming uses the private local development adapter.
- Owner acceptance remains open.
- Owner review remains open.

## Bidder dashboard and same-origin download — 26 Oct 2026

The Contractor Estimator dashboard now loads the qualified, exact-version package references through the server-side session BFF. It displays package version, issue time, exact file-version IDs, frozen drawing revision references and addenda returned by the API. Download actions use a same-origin Next.js route that forwards only the stored server session token upstream and streams approved private/no-store/nosniff responses without exposing API credentials or storage locations.

Evidence: web foundation suite 53/53 passed, including the allowlisted package projection and credential-concealment download path; focused MySQL Tender read/download suite 4/4 passed (30 assertions); TypeScript typecheck and Next.js production build passed; targeted Biome and `git diff --check` passed. API full suite previously passed 252/252 (1,587 assertions), PHPStan passed, and phase OpenAPI integration passed. Full contracts remain 363/365 with accepted PL-01 coverage-pin failures EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12 unchanged.

Still open: addenda/acknowledgements are not joined from an authoritative record; production object storage is not configured; Tender sections, qualification/bids/opening/award/LOA and Owner acceptance remain incomplete. T-01 and its stories remain In progress/unverified. No commit, push, merge or deployment.

## Exact file-reference disclosure — 10 Nov 2026 (unverified)

On the Contractor issued-documents and addenda views, and the Owner current-documents list, exact FileVersion UUIDs remain available inside native collapsed disclosures. This keeps provenance inspectable while leaving document purpose, version and in-page preview controls as the primary content. English/Arabic labels and deferred UI regression assertions were added. No API, authorization, acknowledgement, or file-stream behavior changed. This source-only update has not been tested or browser-reviewed; T-03/W-05 remain open.
