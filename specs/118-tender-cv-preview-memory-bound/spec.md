# Tender private-file preview memory bound

## Purpose

Keep the existing in-page PDF/text CV preview responsive for large or unsupported files. The current technical review component checks the 20 MiB limit only after `response.blob()` has buffered the entire response. Enforce the limit while reading the authenticated stream, cancel the stream as soon as it is exceeded, and show the existing localized unsupported-file state for oversized or non-text/non-PDF data.

## Sources and dependencies

- Existing CV preview: `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx`.
- Existing authenticated exact-file BFF endpoint: `/api/tenders/{tenderId}/bids/{bidId}/team-members/{memberId}/cv`.
- Existing English/Arabic preview messages: `apps/web/src/lib/i18n/dashboard-locale.ts` (`technical.unsupportedCv`, `technical.failedCv`, `technical.cvPreviewTitle`).
- Existing synthetic API CV evidence: `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`, whose controlled-evidence fixture body is `Synthetic CV evidence.`.

## Scope

Extract bounded response reading and format classification into a small browser-safe helper shared by the technical CV view and issued-file preview. Retain authenticated no-store fetches, PDF signature check, text preview, localized loading/error/unsupported states, download fallback, and object-URL cleanup. Read at most 20 MiB; reject a declared `Content-Length` above the cap without consuming the body, and cancel a streamed body immediately when actual bytes exceed the cap. Invalid UTF-8 and binary control data are unsupported formats, not transport errors.

Do not change the API, file authorization, accepted CV formats, download route, upload behavior, or Tender business workflow. Do not add a document-conversion dependency.

## Synthetic data and acceptance identity

- Unit tests use built-in Node `Response` and `ReadableStream` instances with synthetic bytes only: a small `%PDF-` signature payload, UTF-8 text `Synthetic CV evidence.`, invalid UTF-8/binary bytes, and a stream exceeding the cap.
- Test source: `apps/web/scripts/tender-private-file-preview.test.mjs`; no API database, local preview account, username, email, or password is required for these pure helper tests.
- If a later authenticated browser walkthrough is needed, use the local Owner/evaluator preview button on the login page and the existing synthetic eligible bid/team CV. The local role button performs the development login; no fixed email/password is needed. Do not use real contractor files.

## Acceptance criteria

1. A response declaring a body larger than 20 MiB is classified unsupported before any bytes are read, and its body is canceled.
2. A streamed body whose actual length exceeds 20 MiB is canceled at the first chunk that crosses the cap; retained chunks never exceed the cap.
3. A PDF signature yields a PDF preview backed by an object URL, with URL lifecycle remaining owned by the React workspace.
4. Valid UTF-8 text yields a text preview; invalid UTF-8, binary control characters, and other non-PDF binary content yield the existing localized unsupported state.
5. Network/read exceptions still yield the localized failed state; stale request responses do not replace the currently selected member's preview.
6. The same UI behavior is available in English and Arabic without changing the authenticated endpoint or exposing storage metadata.

## Intended files

- `apps/web/src/lib/tenders/private-file-preview.mjs`
- `apps/web/src/lib/tenders/private-file-preview.d.mts`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx`
- `apps/web/scripts/tender-private-file-preview.test.mjs`
- `apps/web/package.json` (include the new regression in `test:foundation`)
- This spec's `plan.md` and `tasks.md`.

## Deferred verification

- Do not run tests, lint, typecheck, or build during the coding phase.
- In bulk verification, run `node --test scripts/tender-private-file-preview.test.mjs`, `node --test scripts/tender-issued-documents-preview.test.mjs`, the complete web foundation suite, web typecheck, targeted Biome, and production build when the agreed batch is complete.
- The task is not complete until those checks pass and the bilingual authenticated browser walkthrough confirms the synthetic PDF and unsupported states.
