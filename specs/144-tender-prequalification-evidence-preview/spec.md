# Tender prequalification evidence preview

## Task alignment

- **Task slice:** in-page preview for exact evidence files in the Owner/Consultant Tender prequalification review dossier.
- **Parent workflow:** Tender technical/financial qualification review and W-04 Tender dashboard acceptance. This UI slice does not close either parent task.
- **User request:** make submitted files viewable in the dashboard without forcing a download; keep download available as a fallback.
- **Boundary:** reuse the existing authenticated evidence read path and the bounded private-file preview introduced for Tender files. Do not expose sealed bid files or add a new authorization path.

## Current implementation and gap

- `evaluation/tender-review-workspace.tsx` shows each selected prequalification submission's evidence filename, kind, exact FileVersion prefix, media type and recorded time, with a download link only.
- The existing same-origin route is `GET /api/tenders/{tenderId}/prequalification/evidence/{fileVersionId}/download`; it uses the signed-in server session and existing BFF/API authorization. It returns private, no-store `application/octet-stream` bytes with `nosniff`.
- `documents/private-file-preview.tsx` already implements the bounded 20 MiB PDF/image/safe-UTF-8-text parser lifecycle for an exact Tender file, but currently constructs only the issued-package download URL.
- The dossier can use this same route-bound preview without changing API, permission, BFF, persistence, or Tender business state.

## Required synthetic data and acceptance identity

- **Source regression fixtures:** `apps/api/tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` for submission/evidence ownership and `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` for authenticated exact-version private stream behavior. These tests create synthetic records and authenticate Laravel actors with `Passport::actingAs`; no reusable email/password is needed.
- **Web source regression:** `apps/web/scripts/tender-issued-documents-preview.test.mjs` and the bounded parser cases in `apps/web/scripts/tender-private-file-preview.test.mjs`. Extend coverage for the prequalification route without running it during the coding phase.
- **Optional local browser identity:** use the local Owner/evaluator preview sign-in shortcut on `/auth/v2/login` when that local account has the current Tender evaluator permission. The private preview-login configuration remains in ignored `apps/web/.env.local`; do not read, print, copy, or record its password. If the local account lacks evaluator permission, use the synthetic API fixture for source coverage and leave authenticated browser review to the bulk phase; do not grant new permission as part of this UI-only slice.
- **Synthetic preview bytes:** use only the existing local Tender prequalification records or feature-test-generated PDF/image/text bytes. Do not seed or upload new persistent records in this slice.

## Acceptance criteria

1. Each evidence file displayed in the selected prequalification dossier has an in-page preview action bound to that exact `fileVersionId` and the existing prequalification evidence route.
2. The preview accepts only the same-origin authenticated route's successful private byte response with `application/octet-stream` and `nosniff`; it never creates a public URL or exposes storage metadata.
3. The existing parser remains bounded to 20 MiB, handles PDF, PNG, JPEG, WebP and safe UTF-8 text by signature/content, rejects bodyless/empty, oversized or unsupported binary content, and cancels chunked bodies after crossing the bound.
4. PDF, supported image, and text evidence render accessibly in-page; unsupported content and authorization/network failures show distinct localized states while preserving a download fallback.
5. Opening another preview, changing the selected submission, closing a preview, or unmounting aborts pending work and revokes any object URL; stale responses cannot replace the current preview.
6. Preview labels and states are available in English and Arabic, with `lang`, RTL logical layout, and `dir="auto"` for user-provided text.
7. Previewing does not submit, decide, acknowledge, alter, or unlock any prequalification or Tender workflow.
8. Sealed financial-envelope files, amounts, and financial-opening routes are not made visible or previewable by this change.

## Dependencies and intended files

- Existing authenticated prequalification evidence route and `downloadTenderPrequalificationEvidence` adapter.
- Existing bounded parser from specs 118/127 and issued Tender preview from spec 119.
- Expected code changes: `tender-review-workspace.tsx`, `documents/private-file-preview.tsx`, `dashboard-locale.ts`, and the existing preview source regression; this spec and its task checklist.
- No API contract, route, grant, database migration, persistent seed, financial opening, email, or payment changes.

## Deferred bulk verification

- [ ] Run focused preview/parser regressions and the Web foundation suite after the coding batch is complete.
- [ ] Run Web lint, typecheck, production build, and `git diff --check` in the same bulk phase.
- [ ] Walk the selected prequalification dossier in English and Arabic with a valid synthetic evaluator account; cover PDF, supported raster, text, unsupported/oversized, unavailable, and download-fallback states.
- [ ] Confirm no financial-envelope bytes or review actions were added to the dossier path.

No tests, lint, typecheck, build, browser walkthrough, contract validator, or diff check is run during this coding slice. Leave parent Tender task status unchanged until bulk verification and Owner review.
