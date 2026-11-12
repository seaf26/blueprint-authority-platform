# T-03 — Issued drawing document Design-source traceability

## Scope and gap

The Contractor's issued Tender documents page already receives Design package identity/version and drawing/revision source fields from the API for drawing documents. It currently renders the revision code and revision ID, but omits the Design package ID and version. Add the missing package source line to drawing-document cards so the Contractor can trace an issued drawing back to the exact Design package revision.

This is a presentation-only T-03 slice. Preserve Tender read authorization, package publication, issued-file access, acknowledgement state, prices, and financial-opening behavior. The same already-scoped read may carry its project ID so the page can apply configured project locale/timezone; this metadata does not grant additional project or Tender access.

## Contract and acceptance criteria

Source of truth: `contracts/openapi/phases/tender.yaml`, `IssuedDocument.source`, and the existing `ReadIssuedTenderDocuments` projection.

1. For an issued drawing document with source metadata, render its Design package ID and package version alongside the existing drawing/revision identifiers.
2. Keep drawing/revision IDs in a readable natural direction inside Arabic RTL pages; do not translate or mutate identifier values.
3. Localize the source label in English and Arabic using the dashboard locale dictionary.
4. Do not show a Design package source row for non-drawing documents or fabricate missing source values.
5. Preserve the existing preview/download, acknowledgement, supersession, and authorization behavior. Any added project ID is derived from the same authorized package read and is used only for presentation settings.

## Existing implementation and dependencies

- `ReadIssuedTenderDocuments.php` builds `design_package_id`, `design_package_version`, `drawing_id`, `revision_id`, `revision_code`, and `revision_version` for drawing-source documents.
- `dashboard-data.mjs` and its declaration parse those existing fields.
- The Contractor page displays the revision code/ID but does not show the Design package ID/version.
- Depends on the existing authenticated issued-documents route and source projection. The project presentation context comes from that same scoped package source; no business decision is required.

## Synthetic source and preview identity

- Source fixture: `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` and the existing Tender issued-file preview fixtures.
- Optional local browser identity: `preview.contractor@example.test` from `apps/web/src/server/auth/preview-login.mjs`, with Tender `d98ee275-8ab8-454a-bdc2-91be8b7453f6` and synthetic package `LOCAL-TECH-REVIEW-001` as documented in spec 119.
- Browser password remains only in its ignored local environment source; do not print or copy it. This coding slice does not seed or mutate preview data.

## Expected files

- `apps/api/app/Modules/Tender/Services/ReadIssuedTenderDocuments.php`
- `contracts/openapi/phases/tender.yaml`
- `apps/web/src/server/auth/dashboard-data.mjs` and `dashboard-data.d.mts`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-committee-clarification-inbox.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`
- `apps/web/scripts/dashboard-data.test.mjs` and `tender-project-region-localization.test.mjs` (regression sources only; do not run until bulk verification)
- This spec and `tasks.md`.

## Deferred verification

- Run the focused source regression and relevant `dashboard-data` / Tender issued-documents tests in the bulk pass.
- Run Web lint, typecheck, and production build when the disk-space blocker is resolved.
- Review the Contractor document list in English and Arabic; verify package ID/version display only for drawing-source rows and remain readable in RTL.
- Keep T-03 and PL-04 open pending complete acceptance, verification, and Owner review.

## Unresolved decisions

None for this presentation-only slice. Broader T-03 supersession/correction traceability and package/BOQ behavior remain governed by their own task criteria.

## Implementation checkpoint — 2026-11-07

- Drawing rows now show the Design package ID and package version when both API fields are valid; other document kinds and incomplete source rows omit this line.
- English/Arabic labels were added. IDs and version numbers use left-to-right `<bdi>` so they remain readable in RTL.
- Added `tender-issued-document-design-source.test.mjs` and registered it in the existing `test:foundation` command. Source-only inspection confirms the command includes the file.
- No tests, lint, typecheck, build, or browser walkthrough were run. Verification remains deferred to the bulk pass, and T-03/PL-04 stay open.
