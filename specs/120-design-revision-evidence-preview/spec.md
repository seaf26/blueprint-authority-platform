# In-page preview for Design revision evidence

## Task brief

- **ID:** PL-14 UI batch; repository spec 120.
- **Owned surface:** Design revision history Web UI, same-origin private evidence delivery, English/Arabic messages, and focused source-contract coverage.
- **Required contracts:** spec 116 authenticated exact revision evidence stream; current Design revisions BFF projection; spec 118 bounded private-file parser; spec 119 Tender preview lifecycle and styling patterns.
- **Checkout:** `codex/site-grade-d-arabic`, with extensive pre-existing shared-worktree edits. Preserve them and limit changes to this spec and intended files below.
- **Checks:** Add focused static/source tests as appropriate. Do not run tests, lint, typecheck, build, API checks, contract validators, diff checks, or browser walkthrough during this implementation batch.
- **Next dependency:** later agreed verification phase; no Notion work.

## User-visible gap and current behavior

The Design revision history page at `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx` lists attached `fileVersionId` metadata but cannot open or download the file. Its page copy explicitly says files cannot be opened or downloaded. The authenticated Design API already exposes the exact private revision stream defined by spec 116. An existing same-origin Design evidence route currently handles upload/attach POST operations at `/api/design/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/evidence`; it has no GET. Tender specs 118/119 provide a bounded 20 MiB PDF/strict UTF-8 text parser and a client preview lifecycle with abort, stale-response protection, and object URL cleanup.

The revision projection exposes the revision ID and attached file version ID. The UI must use only the route tuple `{projectId, drawingId, revisionId}`. It must never accept a storage object ID, file ID, arbitrary FileVersion ID, URL, or other caller-selected file locator.

## Scope

1. Add authenticated same-origin `GET /api/design/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/evidence`, which validates all three path UUIDs and calls the exact API endpoint `GET /api/v1/projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/evidence` with the current server-side session credentials. Stream only the upstream body and return fixed private `no-store`, `application/octet-stream`, `nosniff` headers. Do not expose upstream storage metadata or accept arbitrary file identifiers. Preserve the existing evidence upload/attach POST behavior in the same route file.
2. Add an in-page preview control to every revision row with an attached evidence version. Use the exact revision path, retain a separate same-origin download affordance when the API response permits the same safe stream, and do not render either control for unattached revisions.
3. Reuse `readBoundedPrivateFilePreview` from spec 118 for PDF and strict UTF-8 text only, with its 20 MiB bound. PDF is shown in a titled iframe backed by a temporary object URL. Text is shown in a bounded scrollable `pre` with `dir="auto"`. All other bytes, including binary CAD/DWG content, remain unavailable in preview and receive localized guidance.
4. Abort a pending fetch on close, replacement, or unmount; ignore stale request completions; cancel an over-limit body through the shared parser; revoke object URLs on close/replacement/unmount.
5. Put all newly introduced user-facing copy in `dashboardMessages.en` and `.ar`. Carry active locale and `lang`/`dir` into the Design history page and preview component; use existing semantic styles and logical spacing/alignment so Arabic RTL works without a second style system.
6. Do not modify Tender preview code/parser unless implementation evidence demonstrates a necessary defect. Do not change the API contract, add a storage URL/capability, or add API-side code.

## Exact accepted contracts and routes

- **Source API:** `GET /api/v1/projects/{projectId}/design/drawings/{drawingId}/revisions/{revisionId}/evidence` (spec 116; authenticated exact-revision private stream).
- **Same-origin UI route:** `GET /api/design/projects/{projectId}/drawings/{drawingId}/revisions/{revisionId}/evidence` (new method on the existing Design evidence route; session-cookie authenticated; UUID-only tuple; fixed safe response headers). Existing `POST` on this route remains the evidence upload/attach contract.
- **Revision metadata:** `GET /api/v1/projects/{projectId}/design/drawings/{drawingId}/revisions` through `projectDesignDrawingRevisions` in `apps/web/src/server/auth/bff.ts`; use returned `revisionId` and `fileVersionId` only to decide whether the row is attached. Never construct a download from `fileVersionId`.
- **Preview parser:** `readBoundedPrivateFilePreview(response)` from `apps/web/src/lib/tenders/private-file-preview.mjs`, maximum 20 MiB, PDF signature or fatal UTF-8 without disallowed control characters; unsupported bytes stay unavailable.
- **No business mutation:** preview/download is read-only and causes no Design status, signoff, approval, acknowledgement, upload, or attach mutation.

## Synthetic data and local login details

### Automated API fixture source and exact record IDs

`apps/api/tests/Feature/Design/DesignDrawingEvidenceDownloadTest.php` constructs transient records in its isolated `RefreshDatabase` test and fakes private storage; it does not create reusable browser accounts or a persistent preview dataset. The test's stable IDs are:

- project `70000000-0000-0000-0000-000000000101`
- drawing `80000000-0000-0000-0000-000000000101`
- revision A `90000000-0000-0000-0000-000000000101`, FileVersion `a0000000-0000-0000-0000-000000000101`, fake object version `design-revision-object-101`, bytes `synthetic immutable architectural revision A bytes`
- later revision B `90000000-0000-0000-0000-000000000102`, FileVersion `a0000000-0000-0000-0000-000000000102`, fake object version `design-revision-object-102`, bytes `synthetic immutable architectural revision B bytes`
- foreign-uploader denial revision `90000000-0000-0000-0000-000000000103`; foreign-owner denial revision `90000000-0000-0000-0000-000000000104`; wrong-business-version denial revision `90000000-0000-0000-0000-000000000105`; checksum-failure revision `90000000-0000-0000-0000-000000000106`.
- positive Owner account `60000000-0000-0000-0000-000000000101`; positive appointed Consultant account `60000000-0000-0000-0000-000000000102`; rival account `60000000-0000-0000-0000-000000000103`; unappointed Consultant account `60000000-0000-0000-0000-000000000104`.

These are Passport test actors, not email/password identities. They are appropriate for API test evidence only and do not make the revision page browser-login-ready.

### Browser account and seed path

Spec 121 now provides a dedicated local-only `php artisan design:preview-seed` command and a `Design consultant` login shortcut for `preview.design-consultant@example.test`. The seed creates an exact project-scoped Design grant, current Design appointment, draft revision, immutable FileVersion, and private synthetic PDF. It requires the existing synthetic local Owner/project prerequisites; see spec 121 for deterministic IDs and setup details. The Web preview login still requires the existing local-host/API/enable/password gates. It reads `LOCAL_PREVIEW_LOGIN_PASSWORD` from `apps/web/.env.local`; the API seeder prefers `DESIGN_PREVIEW_PASSWORD` and falls back to `SITE_PREVIEW_PASSWORD` in `apps/api/.env`. Never print or record either password value.

The preview identity and file are **not yet seeded** in the current local database. The seed command was attempted after confirming its local MySQL/database/storage guards, but `127.0.0.1:3306` refused the connection before the prerequisite lookup; no rows or file bytes were written. The authenticated browser walkthrough remains deferred until the local MySQL service is available and the seed command succeeds.

## Acceptance criteria

1. Every attached revision row has a localized preview action and a separate exact-revision download action; unattached rows expose neither file action.
2. Same-origin GET requires the existing session cookie, validates only project/drawing/revision UUID route parameters, and calls only the spec 116 Design endpoint for that tuple. It never accepts a FileVersion, file ID, object ID, URL, or storage path from a query/body/header.
3. Same-origin responses stream the API body and force `application/octet-stream`, `Cache-Control: private, no-store, max-age=0`, `Pragma: no-cache`, and `X-Content-Type-Options: nosniff`; failure payloads disclose no storage metadata.
4. A response recognized by the existing bounded parser as PDF renders in-page. Strict UTF-8 text renders in the bounded scrollable panel. Binary, malformed text, and bodies exceeding 20 MiB show the localized unsupported state and do not render.
5. Closing/replacing/unmounting a preview aborts its request and revokes any object URL; stale results cannot replace the active preview. A successful completion clears its pending controller.
6. All new visible copy exists in English and Arabic dictionaries. The page/component set the active `lang` and correct `dir`; Arabic layout uses logical CSS utilities and controls remain keyboard-operable with visible state.
7. Preview and download are read-only and remain backed by current API authorization for each exact revision request.
8. Existing Tender parser/component files are untouched unless a concrete blocking defect is recorded in the implementation checkpoint.

## Dependencies

- Spec 116 API route and exact-revision stream implementation already present in this checkout.
- Existing session/BFF helpers and exact project/drawing/revision identity on the revisions page.
- Spec 118 bounded private-file preview parser and declaration.
- Existing `dashboardMessages` locale dictionary and `Button`/card/semantic-token styles.
- A Design-scoped browser preview account and durable synthetic local Design file fixture are not present; they are not required to implement the UI or its source-level contracts, but they are required for an authenticated browser walkthrough.

## Intended files

- `apps/web/src/server/auth/bff.ts` (Design evidence stream helper using exact tuple route)
- `apps/web/src/app/api/design/projects/[projectId]/drawings/[drawingId]/revisions/[revisionId]/evidence/route.ts` (authenticated GET; preserve existing POST)
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/page.tsx` (locale, attached-row action, descriptions)
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/drawings/[drawingId]/revisions/evidence-preview.tsx` (bounded preview, download, lifecycle)
- `apps/web/src/lib/i18n/dashboard-locale.ts` (English/Arabic strings)
- `apps/web/scripts/design-revision-evidence-preview.test.mjs` (focused static/source-contract coverage; add but do not execute in this batch)
- `specs/120-design-revision-evidence-preview/spec.md` (this specification)

## Deferred verification

Do not run these during implementation. In the agreed verification phase, run the focused source test, relevant Web static tests, targeted lint, TypeScript, and production build. Run authenticated EN/AR browser walkthrough only after a separately authorized Design preview login and durable synthetic Design evidence fixture are available. API route, OpenAPI, API feature tests, contract validation, and full API checks are outside this UI batch; verify the existing spec 116 contract at the later integration checkpoint. Do not run `git diff --check` in this batch.

## Side-by-side comparison checkpoint — 2026-11-11

The exact-revision preview is now reusable in a Design comparison panel that lets the reviewer choose two attached revisions and open both side by side. Each panel continues to use the existing bounded parser and exact revision route; same-group previews may remain open together, while opening another preview group closes them. English/Arabic controls and empty states are included. This is a visual side-by-side view, not a geometry/redline comparison or CAD conversion; see [spec 234](../234-design-revision-side-by-side-preview/spec.md). Regression, lint, typecheck, build, and browser checks remain deferred.
