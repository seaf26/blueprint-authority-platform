# Tender Review and Award — Repository Research

**Inspected checkout:** `blueprint-authority-platform-pl14`, branch `codex/pl14-completion`, revision `6893f01` (`test: stabilize PL-14 projection coverage`). The checkout was clean at inspection time; the new `specs/111-tender-review-award/` and plan documents were added afterward. No tests were run during this inventory.

## Existing Tender foundations

- `TenderPackagePublicationService::publish(User $user, string $projectId, array $input): array` pins the BOQ file version, specifications, scope, deadlines and prequalification configuration. Repository boundary: `TenderPackageRepository` and `EloquentTenderPackageRepository`; migration pattern begins at `apps/api/database/migrations/2026_10_26_090000_create_tender_package_publication_tables.php`.
- Preliminary Pass/Fail is implemented in `EvaluateTenderPrequalification::execute(User $user, string $tenderId, string $commandId, array $input): array` and `SubmitTenderPrequalification::execute(User $user, string $tenderId, array $input): array`. It uses active central criteria, evidence pins, attempt windows and configured deadlines. There is no post-price weighted technical/financial runtime assessment.
- `ManageTenderSetup` versions project/work-field criteria, not tender-specific technical/financial scoring criteria. `ConfigureTenderOpening::execute(User $user, string $tenderId, array $input): array` and `ReadTenderOpeningWorkspace::execute(User $user, string $tenderId): array` provide an append-only committee roster and attendance threshold.
- `SubmitSealedTenderBid::execute(User $user, string $tenderId, array $input): array` binds a sealed receipt to package version, technical evidence and a protected financial envelope. The BOQ is a pinned file version, not itemized price rows.
- `TenderAddendumService::publish(...)` and `acknowledge(...)` create numbered addenda and acknowledgements. Current behavior does not amend the authoritative deadline or accept post-addendum bid revisions.
- `TenderClarificationService::ask/answer/read` implements bidder-initiated Q&A and scope-change disposition. No committee-initiated bidder-specific request, mail transport, inbound email matching or quarantine exists.
- `WorkflowOutboxEventBus` and `RelayWorkflowOutbox` provide internal workflow event delivery, not email dispatch.
- Tender API contracts describe recommendation/award approval and LOA operations in `contracts/openapi/phases/tender.yaml`, but matching recommendation/approval runtime services and routes are absent. The fixture validator currently assumes CEO approval.

## Existing Site and evidence foundations

- Site contract and validators: `contracts/openapi/phases/site.yaml`, `contracts/fixtures/site.fixture.json`, `contracts/schemas/site-contracts.schema.json`, `contracts/schemas/site-fixture.schema.json`, `contracts/scripts/validate-site.mjs`, and `contracts/scripts/validate-site.test.mjs`.
- Site runtime routes are in `apps/api/routes/api.php`; module bindings are registered by `apps/api/app/Modules/Site/Providers/SiteServiceProvider.php` from `apps/api/bootstrap/providers.php`.
- Existing Site services cover inspections, contractor drawings, RFIs, NCRs, meetings and daily reports. No contractor team/person assignment or work-commencement command exists; the design therefore adds an explicit commencement authorization/record command to make the no-start rule enforceable.
- `UploadScopedEvidenceFileVersion::handle(ScopedFileUpload $command): FileVersionUploadOutcome` is the reusable upload operation. There is no generic public evidence upload/read route; modules expose scoped, record-specific endpoints. `ExportScopedEvidenceFileVersion::resolve(...)` is an internal resolver, not a public download API.
- Contracts site handover records (`RecordContractSiteHandover::create/revise/sign`) do not implement team-member approval or a commencement gate.

## Contract/test workflow

- Tender contracts/fixtures/validators: `contracts/openapi/phases/tender.yaml`, `contracts/schemas/tender-contracts.schema.json`, `contracts/schemas/tender-fixture.schema.json`, `contracts/fixtures/tender.fixture.json`, `contracts/scripts/validate-tender.mjs`, and `contracts/scripts/validate-tender.test.mjs`.
- Route/OpenAPI consistency: `apps/api/tests/Feature/Foundation/ApiRouteOpenApiInventoryTest.php`.
- API scripts: `composer test`, `composer run format:check`, and `composer run analyse`; focused Laravel tests use `php artisan test tests/Feature/<Module>/<TestFile>.php` from `apps/api`.
- Contract scripts: `npm test`, `npm run validate`, and `npm run lint:openapi` from `contracts`; focused Tender validator command is `node --test contracts/scripts/validate-tender.test.mjs`.
- CI uses MySQL and Redis. SQLite alone is not evidence for MySQL locking/concurrency behavior.

## Spec Kit and tracking

- `.specify` is initialized for Spec Kit `0.12.16` with Codex integration and sequential numbering. Highest existing spec is `110-company-subscription-read-projection`; this feature uses `111-tender-review-award`.
- There is no repo-root `queue.md` or `tasks.md`; feature tracking uses `specs/*/tasks.md`, and the repository constitution says Notion owns task/progress tracking.
- The formal TEN-01 source is in Notion, not a separate file in this repository. Owner-resolved changes must be recorded as a versioned successor decision without rewriting TEN-01 v1 in place.
