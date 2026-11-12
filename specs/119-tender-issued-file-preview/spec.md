# In-page preview for issued Tender files

## Purpose

Let the registered Contractor inspect the exact issued package file or addendum replacement in the Tender workspace without downloading it first. Keep the existing private, current-authority exact-file route as the only source of bytes.

## Sources and dependencies

- T-01 task: `https://app.notion.com/p/400364308dec81648c30d960d1b607b9`.
- BA-T01 source criteria: issued scope/document versions and numbered addenda remain immutable; bidders receive and review the exact version.
- Approved exact-file boundary: PL-04 `specs/019-controlled-evidence-contracts/pl04-delivery-decision.md` and current Tender issued-document download endpoint.
- Existing Contractor workspace: `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx` and `tender-document-actions.tsx`.
- Existing same-origin private download route: `apps/web/src/app/api/tenders/[tenderId]/documents/[fileVersionId]/download/route.ts`.
- Shared bounded file parser from spec 118: `apps/web/src/lib/tenders/private-file-preview.mjs` (PDF/text only, maximum 20 MiB).

## Scope

Add a preview control beside each exact issued package document and each exact addendum replacement file. Fetch one exact FileVersion through the existing authenticated same-origin download route; show PDF in the page or safe UTF-8 text in a bounded text panel. Preserve download as a separate fallback. Oversized and unsupported formats use localized guidance; authorization/network failures use a distinct localized error. Revoke object URLs when a preview closes, another preview is selected, or the component unmounts.

Do not add a new API, route, permission, signed URL, browser URL containing storage metadata, export, MIME conversion, upload, acknowledgement mutation, or Tender business rule. The preview itself must not acknowledge an addendum.

## Synthetic data and acceptance identity

- Automated UI contract test source: `apps/web/scripts/tender-issued-documents-preview.test.mjs`; it inspects the page, shared preview component, same-origin route, and English/Arabic locale dictionary. It requires no database, login, or password.
- Bounded parser cases are supplied by `apps/web/scripts/tender-private-file-preview.test.mjs`: synthetic PDF, UTF-8 text, invalid/binary bytes, and over-limit response streams.
- API fixture source for exact private Tender versions: `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`, using test-created records/private storage and Passport actors; no fixed password is used.
- Optional local browser identity: use the login page's local **Sign in as Contractor** button. The existing guarded seeder `apps/api/database/seeders/LocalTenderRegistrationPreviewGrantSeeder.php` binds account `c3000000-0000-4000-8000-000000000003` to Tender `d98ee275-8ab8-454a-bdc2-91be8b7453f6`, package `LOCAL-TECH-REVIEW-001`, with exact Tender documents-read grant and registered synthetic company. The seeded user email is `preview.contractor@example.test`; login is by the local role button, so no password is required. Do not use real contractor files.

## Acceptance criteria

1. Each issued package file and addendum replacement is previewed using its exact displayed FileVersion ID through the existing authenticated route.
2. PDF files render in an accessible titled in-page viewer; safe UTF-8 text renders in a scrollable `dir="auto"` panel.
3. Unsupported/oversized files show localized unsupported guidance and retain the exact file's download link.
4. Unauthorized/unavailable responses show localized failure guidance and never produce a preview URL or content.
5. Opening a different file closes the prior preview, revokes its object URL, and aborts its pending fetch; stale responses cannot replace the newly selected file's preview.
6. English and Arabic strings are localized, the component carries locale `lang`/direction, and Arabic continues to use logical layout.
7. Previewing does not acknowledge an addendum or change any Tender state.

## Intended files

- `apps/web/src/lib/tenders/private-file-preview.mjs` and `.d.mts`.
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/private-file-preview.tsx`.
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx`.
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx`.
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx` (shared parser import).
- `apps/web/src/lib/i18n/dashboard-locale.ts`.
- `apps/web/scripts/tender-issued-documents-preview.test.mjs` and the shared parser test from spec 118.
- `apps/web/package.json`.
- This spec's `plan.md` and `tasks.md`.

## Deferred verification

- No tests, lint, typecheck, or build during coding.
- Bulk phase: run both focused Node tests, full Web foundation tests, TypeScript, targeted Biome, and a bilingual browser walkthrough on the local synthetic Contractor account. Keep PL-04/T-01 open until their full acceptance and owner gates pass.
