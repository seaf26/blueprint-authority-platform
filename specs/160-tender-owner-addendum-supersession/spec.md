# T-03 — Persisted addendum supersession relationship

## Scope and verified gap

The Tender OpenAPI schema exposes `AddendumRead.supersedes_number`, and the Contractor issued-document UI can display that field. The previous implementation could not produce a non-null value because storage and publication had no predecessor relation.

Implementation uses explicit optional predecessor selection: an Owner may select one earlier published addendum, and omitted/null means no supersession. The application never infers a relationship from numbering. Publication rejects a predecessor that is missing from this Tender or already has a successor. The package row lock and unique predecessor index prevent concurrent duplicate successors.

## Contract and acceptance criteria

Source of truth: `contracts/openapi/phases/tender.yaml` (`AddendumRead.supersedes_number`), the current tender addendum migration and publication flow, and the owner's T-03 task definition.

The development implementation must:

1. Capture which earlier addendum, if any, the new addendum supersedes.
2. Persist that relation immutably with the published addendum and expose its addendum number through the contracted read projection.
3. Display the relationship to the authorized Owner and registered Contractor wherever addendum history is presented, in English and Arabic, with numbers kept LTR in RTL content.
4. Leave the field absent/null when an addendum does not supersede another; never infer a predecessor from sequence alone.
5. Preserve addendum numbering, publication authorization, acknowledgement, document versioning, and bid-revision behavior.
6. Verify authorization, tender scoping, persistence/read parity, nullable behavior, and bilingual presentation using synthetic addenda.

The publish contract accepts nullable `supersedes_number`; the workspace returns immutable published history. This is a product-level development default and does not change award, opening, financial, or legal effects.

## Existing implementation and dependencies

- OpenAPI has the optional read property `supersedes_number`.
- A forward migration adds a nullable self-reference and unique successor constraint while preserving immutability triggers.
- `TenderAddendumService` normalizes omission to null, resolves the explicit predecessor within the same Tender, and rejects stale/reused predecessors before writing the issue/audit/outbox records.
- The Owner workspace and Contractor issued-document projection expose the predecessor number; the Owner UI selects and displays the relationship in English and Arabic.

## Synthetic data and preview identity

Use existing synthetic addendum and tender fixtures in `apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php` and `apps/web/scripts/tender-addendum-ui.test.mjs`. Browser review uses the Owner preview identity configured by `LOCAL_PREVIEW_OWNER_EMAIL` and a qualified Contractor preview identity from the local preview role map. Passwords remain in ignored local environment files. No production data or database mutation is authorized by this spec.

## Expected files after the decision

- `contracts/openapi/phases/tender.yaml` and its generated/validated contract artifacts, if the publish request needs a new field.
- A new migration for the predecessor relation, unless the approved contract selects a different model.
- `apps/api/app/Modules/Tender/Services/TenderAddendumService.php`
- `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderAddendumRepository.php`
- Addendum publish/read request DTOs, controllers, and feature tests.
- Owner and Contractor addendum history screens and English/Arabic locale strings.
- This spec and `tasks.md`.

## Deferred verification checklist

- [ ] Contract validation and route/OpenAPI parity.
- [ ] API tests for authorized publication, denied scope, predecessor persistence, nullable addenda, invalid/reused predecessor, and read parity.
- [ ] Web source checks, lint, typecheck, and build.
- [ ] Bilingual Owner and Contractor browser walkthrough with and without a predecessor.
- [ ] Exact result reviewed by the owner before T-03 status changes.

## Current implementation state

Coding is in progress. The API, migration, read projections, Owner selector/history, localization, OpenAPI, and synthetic regression coverage have been updated. The tests, route/OpenAPI parity, and bilingual browser walkthrough remain deferred to the agreed bulk verification phase. T-03 remains open until that evidence is reviewed.
