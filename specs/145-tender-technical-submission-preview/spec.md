# Tender technical submission preview

## Task alignment

- **Task slice:** preview the exact Contractor technical submission in the technical-bid review workspace.
- **Parent workflow:** Tender technical evaluation and W-04 Tender dashboard acceptance. This preview does not assess the offer or close a task.
- **User request:** reviewers should inspect supported files in-page instead of being forced to download them.
- **Boundary:** reuse the existing authenticated technical-document BFF route and bounded Tender file preview. Financial envelopes remain sealed and inaccessible here.

## Current implementation and gap

- `evaluation/technical/technical-review-workspace.tsx` presents the technical submission as a direct link and already has an audited download route.
- The authenticated same-origin path is `GET /api/tenders/{tenderId}/bids/{bidId}/technical-document`; it resolves the current session, calls the exact Tender BFF adapter, and returns private no-store `application/octet-stream` bytes with `nosniff`.
- The shared `TenderPrivateFilePreview` introduced in spec 144 accepts exact same-origin `/api/tenders/` paths, applies the bounded 20 MiB parser, and keeps a separate download fallback.
- No new API, permission, storage route, bid mutation, or financial-envelope path is needed.

## Synthetic data and acceptance identity

- **API regression source:** `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`, especially its exact technical-document stream case. It creates synthetic Tender/bid/file-version records and uses `Passport::actingAs`; no password is required for automated source coverage.
- **Web source regression:** `apps/web/scripts/tender-issued-documents-preview.test.mjs` and bounded parser cases from `tender-private-file-preview.test.mjs`; add assertions only, without executing them in the coding phase.
- **Optional browser identity:** use the existing local Owner/evaluator shortcut on `/auth/v2/login` when the local account has the exact current technical-evaluation permission. The password remains in ignored local Web/API environment configuration; do not record or print its value. If the local evaluator account or synthetic bid is unavailable, defer browser acceptance rather than grant new authority or create a bid through a workflow mutation.
- **Synthetic bytes:** use existing Tender fixtures/local synthetic bid records only. No persistent data or real Contractor documents are introduced.

## Acceptance criteria

1. The selected bid's technical file has an in-page preview action bound to that exact bid and the current technical-document BFF path.
2. Preview fetches only a same-origin `/api/tenders/` path and requires a successful `application/octet-stream` response with `nosniff` before parsing.
3. The shared parser's 20 MiB cap and PDF, PNG/JPEG/WebP, safe UTF-8 text, bodyless-response, unsupported-binary, and oversized-response behavior apply unchanged.
4. Preview has distinct localized loading, failure, unsupported and close states plus a separate fallback download action; supported files render accessibly.
5. Opening a different file, changing the selected bid, closing the preview, or unmounting aborts pending requests and revokes object URLs; stale responses cannot replace the current bid's preview.
6. English/Arabic copy carries locale and direction; text content remains `dir="auto"`.
7. Preview does not save an assessment, change a score, rank bidders, acknowledge an addendum, or read any sealed financial file.

## Dependencies and intended files

- Existing `downloadTenderTechnicalBid` BFF adapter and same-origin technical-document route.
- Existing `TenderPrivateFilePreview` and parser from specs 118/127/144.
- Expected changes: `technical-review-workspace.tsx`, `dashboard-locale.ts`, the existing preview source regression, and this task ledger.
- No API, BFF, database, permission, route inventory, OpenAPI, seed, or business-rule changes.

## Deferred bulk verification

- [ ] Run focused Tender preview/parser regressions and the Web foundation suite after the code batch is complete.
- [ ] Run Web lint, typecheck, production build, and `git diff --check` in the bulk phase.
- [ ] Walk a synthetic technical bid in English and Arabic, covering PDF, supported image/text, unsupported/oversized, authorization failure, and download fallback.
- [ ] Confirm the technical workspace still does not expose financial-envelope bytes or amounts.

No tests, lint, typecheck, build, browser walkthrough, validator, or diff check is run during this coding slice. Parent Tender/W-04 status remains unchanged until full acceptance and Owner review.
