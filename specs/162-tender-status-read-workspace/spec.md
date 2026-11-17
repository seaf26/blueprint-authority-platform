# T-07 — Role-scoped Tender status workspace

## Goal and scope

Implement the existing read-only `GET /api/v1/tenders/{tenderId}/status` contract and expose it in the Owner and Contractor Tender dashboard. This is a T-07 slice only; it does not finish T-07 or its upstream dependencies.

## Implementation checkpoint

- Task: T-07 status read workspace; current revision before this source-only completion pass: `5470a1d` on `feature/blueprint-completion`.
- Owned changes: the Tender status read projection/API route and its exact role-scoped local preview grants, plus the session-bound dashboard adapter, page, locale copy, and deferred regression sources listed below.
- Required contracts: the Tender OpenAPI status envelope, route inventory, Tender fixture projection, and existing current authority/grant rules.
- Next dependency: bulk API/contract/Web/browser verification followed by Owner review; no implementation dependency or business decision blocks the read-only slice.

Source of truth:

- `contracts/openapi/phases/tender.yaml`: `getTenderStatus`, `TenderStatusEnvelope`, `OwnerTenderStatus`, `ContractorTenderStatus`, and `PendingTenderItem`.
- `contracts/scripts/validate-tender.mjs::projectTenderStatus` and `contracts/scripts/validate-tender.test.mjs` for the approved actor-specific projection examples.
- BA-T17/T-07 mapping in `specs/006-tender-contracts/verification.md`.
- User-approved boundaries: prices stay sealed; status must be scoped to the current Owner or Contractor company; no mail dispatch.

## Existing implementation and gap

- OpenAPI and the Tender synthetic fixture define the status read shape and contract projection cases, including the role-denial `403` outcome.
- This change adds the scoped database-backed Tender service/controller/route and the role-aware dashboard status page, BFF, navigation links, local preview grants, and regression sources.
- The Contractor status page also reads the existing own-bid receipt endpoint and displays only its server-received timestamp when the role-scoped status says a bid was submitted; the status projection contract remains unchanged and the page does not render envelope or file identifiers.
- The remaining gap is verification: API lifecycle and denial paths, OpenAPI/route-inventory coverage, Web checks, and authenticated bilingual walkthroughs remain deferred to the agreed bulk pass.
- Existing source records provide package stage/schedule, registrations, qualification attempts/decisions, sealed bid receipts, clarifications/responses, addenda, recipients, and acknowledgements. This task adds no persistence schema.

## Owner company type compatibility checkpoint — 2026-11-12

The Owner status projection accepts current `Owner` and legacy `Client` company types, while still requiring the exact package owner-company match and current `owner-procurement-manager` role grant. A regression source changes the synthetic Owner company type to `Owner` and asserts the scoped status response. No Contractor projection, financial field, authority rule, or public response shape changes. Verification remains deferred to the coordinated Tender/MySQL bulk pass.

## Acceptance criteria

1. `GET /api/v1/tenders/{tenderId}/status` authorizes the current actor against the exact package/project scope using `tender.status.read`; it derives the audience from current authority and never trusts a caller-supplied company or audience.
2. An authorized Owner Procurement Manager receives the exact `OwnerTenderStatus` shape, including the scoped `projectId` presentation context: package stage, registration/qualification/disqualification/submitted/no-bid counts, configured prequalification/bid/opening deadlines, and unanswered clarifications or required addendum acknowledgements with accountable party and age.
3. An authorized Contractor Estimator receives the exact `ContractorTenderStatus` shape for its current company only, including the same scoped `projectId` presentation context: own registration, current qualification state, acknowledged addendum numbers, own bid status, and own clarification IDs.
4. A wrong company, revoked/expired/mismatched grant, unknown tender ID, or unauthorized role receives the contract-appropriate concealed/denied result and no partial projection.
5. The response contains no monetary values, price/amount fields, sealed-envelope identifiers, file storage metadata, rival company private evidence, or bid document content. The read path does not open, download, compare, rank, or mutate bids.
6. If a required deadline/source fact is absent or malformed, including an impossible calendar date that a date parser could normalize, fail as unavailable under the existing source-unavailable response with no partial projection; do not invent or normalize a deadline or stage.
7. English and Arabic dashboards link to the status view from the Contractor's opportunity/registration paths and the Owner Procurement Manager's Tender-opening rows. Committee rows do not expose a link to this role-protected view. The page handles ready, empty/no-registration, denied, unauthenticated, and unavailable states, uses locale-aware dates, and supports RTL. When the Contractor has a submitted bid and the separate own-bid endpoint returns its receipt, show the server-received timestamp only.
8. Email, financial opening, prices, recommendation, award, LOA, signing, and deployment remain unchanged and inactive.

### Contractor bid-status timing

The Contractor projection uses three states for its own package version: `submitted` when an exact current-package receipt exists; `not-submitted` while the effective bid window remains open; and `no-bid` only after the package is closed or the latest effective bid deadline has passed. A deadline extension therefore keeps an unsubmitted bidder in `not-submitted` until the extended deadline. The Owner's `noBidQualified` count follows the same effective-deadline boundary. This read projection does not close the package or run a scheduler.

## Implementation checkpoint — deadline-aware no-bid status

- Contractor status no longer labels a bid as “no bid” while the effective submission window is open. The read service derives `not-submitted` versus `no-bid` from the package close state and latest effective bid deadline; a submitted receipt remains `submitted`.
- Synchronized the enum and timing description in Tender OpenAPI, JSON Schema, the synthetic projection validator, strict web parser/types, and localized status UI. English and Arabic now distinguish “not submitted yet” from the final no-bid state.
- Regression sources cover pre-deadline, post-deadline, exact-deadline contract projection, deadline extension, API projection, strict BFF parsing, and localized display. No tests or validators have been run; include them in the coordinated bulk pass. T-07 remains open pending full verification and review.
- The Owner's empty pending-items section now has an explicit EN/AR message when no clarification response or addendum acknowledgement is outstanding; a deferred source assertion protects the rendering.

## Contractor package context — 2026-11-12

The Contractor status card now explicitly displays the current issued package business version already returned by the scoped status projection. This lets the bidder identify which package its qualification, addendum acknowledgements, and bid status relate to. The label and number formatting follow the active project locale; the Owner view and API/OpenAPI/fixture shapes are unchanged. The existing status regression source now covers the EN/AR labels and rendering. Checks and browser walkthrough remain deferred to the coordinated bulk pass; T-07 stays open.

## Owner status navigation — 2026-11-12

The Owner `my-openings` response exposes `can_read_status`, computed by the API through the existing `ScopedAccessPolicy` for `tender.status.read`, the exact Tender/project scope, the current actor, and the published record state. It returns only a boolean capability; it does not return status fields or counts. The UI renders the localized status link only when this value is true. Opening-only Procurement Manager grants and committee grants receive false, while a Procurement Manager grant containing both opening and status-read permissions receives true. The status endpoint's authorization and projection are unchanged, and neither the list page nor BFF probes it. Deferred API, contract, and web regression sources cover the capability; include them in the coordinated bulk pass.

## Owner pending addendum accountability privacy — 2026-11-16

Owner pending addendum rows previously used the responsible Contractor's raw company UUID as `accountableParty`, and the page rendered that value. The current read view has no bidder follow-up action that needs this internal ID, so the projection now emits the generic `Contractor` role category. Clarification accountability remains `Design.ProjectDirector`. OpenAPI, JSON Schema, synthetic contract projection, strict Web parsing, and the EN/AR labels now accept and render only those two role categories; a raw company UUID makes the response unavailable. The API and Web regression sources cover an outstanding acknowledgement and reject the raw identifier. Owner aggregate counts and authorized Owner workflow data remain unchanged; Contractor projections remain company-scoped. No financial fields or opening/evaluation/award behavior changed. Regression sources and contract validation remain deferred to the coordinated bulk pass; T-07 stays open.

## T-07 malformed deadline checkpoint — 2026-11-13

Required package deadlines now use strict database timestamp parsing that rejects parser warnings and values that do not round-trip exactly. The validated deadline objects are reused for bid-window timing and every returned/formatted deadline, so impossible calendar values cannot be normalized into a successful status projection. Added an API regression source that supplies an impossible stored deadline at the repository boundary; it asserts the existing unavailable response and absence of partial `data`. `php -l` passed for the service and feature regression source, and `git diff --check` passed. The API regression itself was not run and remains deferred to the coordinated API/Tender bulk pass; T-07 remains open.

## Dependencies and data

- Existing Tender OpenAPI operation/schema and route-inventory validation.
- Existing Tender package and current configuration, registration, qualification, sealed receipt, clarification, addendum recipient, and acknowledgement records.
- Synthetic API records from `contracts/fixtures/tender.fixture.json` and current feature-test factories/fixtures. API tests use the existing Owner Procurement Manager and Contractor Estimator actor patterns in Tender feature tests. Browser review uses preview identities from `apps/web/src/server/auth/preview-login.mjs`, with Owner email from `LOCAL_PREVIEW_OWNER_EMAIL`; passwords remain in ignored local environment files.
- Upstream task behavior is read only. T-07 still depends on full T-02–T-06 and PL-08 acceptance; this slice consumes only persisted/readable current source facts.

## Expected files

- API: new Tender status repository contract/implementation, service, controller, provider binding, route registration, and explicit `403` OpenAPI response under `apps/api/app/Modules/Tender/**`, `apps/api/routes/api.php`, and `contracts/openapi/phases/tender.yaml`.
- API regression source: `apps/api/tests/Feature/Tender/TenderStatusReadTest.php` and `apps/api/tests/Unit/Tender/LocalTenderRegistrationPreviewGrantSeederSafetyTest.php`.
- Route inventory: `contracts/fixtures/api-route-inventory.fixture.json`; do not alter accepted evidence pins.
- Web BFF: `apps/web/src/server/auth/bff.ts`, `dashboard-data.mjs`, and `dashboard-data.d.mts`; new session-bound same-origin status route under `apps/web/src/app/api/tenders/[tenderId]/status/route.ts`.
- UI: new role-aware status page/loading state under `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/status/`, plus links from the existing Contractor and Owner Tender entry pages.
- English/Arabic status copy and source regression coverage in the existing dashboard locale and Web test conventions.
- Local synthetic Contractor Estimator and Owner Procurement Manager status grants through the existing exact Tender preview seeder.
- This spec and `tasks.md`.

## Deferred verification checklist

- [ ] Serial isolated-MySQL API tests for both audiences, own-company isolation, wrong role/company, revoked grant, missing source, and no sealed/private field leakage.
- [ ] Tender OpenAPI/route inventory and aggregate contract validation; preserve accepted pins.
- [ ] Focused Web data/route regression, lint, typecheck, and production build.
- [ ] Authenticated Owner and Contractor walkthrough in English and Arabic, including no-registration, denied, and unavailable states.
- [ ] Exact result reviewed by the Owner; keep T-07 open until its full criteria and dependencies pass.

## Unresolved decisions

None for this contract-shaped read-only slice. The endpoint does not define or enable bidder withdrawal, follow-up scheduling, status mutation, or financial disclosure; those remain outside scope.
