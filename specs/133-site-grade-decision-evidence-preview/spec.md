# Site Grade C/D decision evidence preview

## Task brief

- **Task ID:** SITE-GRADE-DECISION-EVIDENCE-PREVIEW-01.
- **Parent acceptance:** E-03 / BA-E03 and Site dashboard evidence-preview acceptance in W-05.
- **Current checkout:** `codex/site-grade-d-arabic`; preserve the existing dirty worktree and `tmp/`.
- **Goal:** let an already-authorized Site inspection reader preview the exact image evidence attached to a Grade C or Grade D decision from the inspection history, using the existing in-page preview component.
- **Current behavior:** the scoped inspection projection exposes Grade C/D decision evidence FileVersion IDs and the detail page renders those IDs as text. The current inspection evidence download route accepts only evidence attached directly to the original Contractor inspection request, so decision evidence cannot be previewed through it.
- **API contract:** extend the existing exact Site inspection evidence stream only to FileVersions that are (a) attached to that exact current scoped IR's Grade C or Grade D decision projection, and (b) verified against immutable decision evidence refs plus original Controlled Evidence metadata. Preserve concealment for all other IDs. The exact record/contract/project/company/owner/business-version checks remain mandatory. No raw storage metadata, new role, broader list/read permission, state change, or decision semantics.
- **Web behavior:** replace raw Grade C/D decision evidence IDs in correction history with `SiteEvidencePreview` controls using the existing session-bound exact evidence route. Reuse existing EN/AR labels, bounded preview size, signature-based PDF/image detection, abort, object-URL cleanup, and download fallback. Preserve the visible exact evidence identifier where useful for audit/readability.
- **Out of scope:** Grade A/B decision-photo previews, new upload or grading flows, notification/payment effects, changes to allowed preview formats/size, or any change to Grade C/D authority/outcomes.

## Required acceptance criteria

1. A currently authorized inspection reader can stream/preview a FileVersion only when it is present on that exact IR's immutable Grade C or Grade D evidence refs and the scoped read projects the same FileVersion ID.
2. Grade decision evidence ownership must resolve to the exact original `inspection-evidence` source, same project and Contract, stored decision Consultant company, IR record ID, and stored original business version. Validate the original private object version/checksum before returning bytes.
3. Evidence from another inspection, decision, Contract, company, business version, replaced/unattached FileVersion, or inaccessible/revoked grant is concealed consistently; the current inspection route must keep its existing Contractor-owned source-evidence path working.
4. Started/completed Site evidence-delivery audit events remain emitted for permitted decision evidence, and a failed/aborted stream is not recorded as successful completion.
5. Inspection history exposes preview and download fallback in English and Arabic without changing RTL, source links, grade results, or any business workflow.
6. Preview retains the existing 20 MiB bound, same-origin authenticated BFF, `private, no-store`, `nosniff`, signature detection, keyboard operation, and object-URL cleanup.

## Data and local acceptance identities

- **API synthetic records:** use existing Grade C/D construction helpers and exact evidence fixtures in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`; do not add real or hand-copied records. Relevant source behavior is the Grade C/D decision creation and `inspection_photo_evidence_refs` pinning. This test source creates current Contract, appointment, claimed IR, and Controlled Evidence versions needed for API acceptance.
- **Contract fixture reference:** `contracts/fixtures/site.fixture.json`, `SITE-GRADE-C` and `SITE-GRADE-D`, define the no-quantity/no-automatic-NCR and one-linked-NCR outcomes. They are contract examples, not runnable file bytes.
- **Browser identity source:** `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php` provisions `preview.consultant@example.test` and `preview.contractor@example.test`. Password values are supplied through private local env (`SITE_PREVIEW_PASSWORD`, with local-preview login gating); never put values in this spec, source, command output, or Notion.
- **Current browser data limitation:** that seeder does not create Grade C/D decisions, their photos, or an Active/Available Contract. Do not claim authenticated browser acceptance from the current seed. A future local-only preview fixture must add clearly synthetic Grade C and Grade D history plus image/PDF bytes and an eligible current contract/authority path; keep it separate from production seeders and preserve existing activation gates.
- **Browser locales:** use the dashboard's existing English and Arabic locale switch. The preview component already owns supported-format messaging and RTL-safe layout.

## Dependencies and files

- Existing private evidence stream and same-origin BFF for `GET /api/v1/contracts/{contractId}/site/inspections/{inspectionId}/evidence/{fileVersionId}`.
- Existing `ReadScopedSiteInspection`, Grade C/D decision repositories, `FileVersionRepository`, private object store, and `SiteEvidencePreview`.
- Expected owned files: Site evidence download service and its focused API fixture/regression; Site OpenAPI route description and coverage fixture only if its behavior text needs adjustment; existing BFF route only if headers need a safe adjustment; inspection history detail page; this spec/task record.
- No new migration or public API path is expected.

## Bulk verification checklist (deferred until code batch completion)

- [ ] Isolated serial MySQL: allowed exact Grade C evidence stream and Grade D evidence stream.
- [ ] MySQL denials: foreign IR, foreign Contract/company, non-pinned ID, stale version, replaced/unscoped FileVersion, revoked/current-authority denial, and preservation of existing Contractor original-evidence delivery.
- [ ] Audit bytes and failure/abort stream completion behavior.
- [ ] Site phase OpenAPI and route inventory/coverage; aggregate contract checks.
- [ ] Focused Web route/data checks and preview rendering source coverage.
- [ ] Changed-file Pint/Biome, API static analysis, Web typecheck/build, and final `git diff --check`.
- [ ] Authenticated EN/AR browser walkthrough only after a clearly synthetic preview record fixture and eligible local contract exist; keep this in the final bulk verification pass.

## Status

Implementation source may be added under this task, but all runtime, static, contract, and browser acceptance remains unverified until the agreed bulk pass. Do not mark E-03/W-05 Done or update task status based on source inspection alone.
