# Contractor Tender draft evidence preview

## Task alignment

- **Task slice:** T-04 / W-05: allow the bidder to inspect uploaded technical evidence and named-team CVs before final submission.
- **Parent workflow:** qualified Contractor sealed-bid draft.
- **Boundary:** only the current company's technical file and staged CVs are eligible. The encrypted financial envelope is never returned by this read path.

## Read contract

Add an authenticated exact-file GET scoped to one Tender and one FileVersion. The API re-resolves the active Contractor account, current `tender.bid.submit` authority, published package, own registered company, current passing qualification, and own current draft. The FileVersion must be either the draft's exact technical envelope or one of its staged CVs, with exact project/company/Tender/owner/business-version/evidence-kind provenance. Deny financial, foreign, guessed, stale, and superseded IDs before opening bytes or writing a delivery audit.

Deliver the private original through the existing checksum-verifying object store with no-store/nosniff headers, exact content length, and start/completion audit. The UI uses the bounded existing in-page Tender preview for a saved technical upload and each saved CV. Unsubmitted files do not acquire submission or receipt status by being previewed.

## Synthetic acceptance sources

- API regression source: `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` creates an eligible synthetic draft with technical evidence, a named-team CV, and a separate financial envelope. It allows the two technical sources, denies the financial ID and a second company's guessed ID, and asserts denials write no delivery-start audit.
- Web regression source: `apps/web/scripts/tender-issued-documents-preview.test.mjs` asserts draft technical/CV previews use the exact FileVersion route and have no financial preview path.
- No local password or persistent preview seed is required.

## Acceptance criteria

1. Current eligible Contractor can preview only its own exact staged technical file and CVs before submission.
2. Current eligible Contractor can preview only its current technical file and submitted team CVs after submission; current revision selection remains exact-version bound.
3. Financial-envelope identifiers are not accepted as file references and no ciphertext/decrypted financial bytes are queried or returned.
4. Missing/revoked authority, another company, stale or mismatched FileVersion provenance, non-current Tender package, and failed qualification are concealed without a delivery-start audit.
5. Delivery streams the checksum-verified exact original with private no-store/nosniff headers, exact Content-Length, and completion audit only after all bytes are sent.
6. English/Arabic Contractor page uses the existing bounded preview behavior and labels a saved-file preview as draft evidence, distinct from the official receipt state.

## Deferred bulk verification

- [ ] Run API/MySQL exact-file, bidder-scope, grant-revocation, and sealed-financial regression sources.
- [ ] Validate the new API route against OpenAPI and route inventory.
- [ ] Run Web preview/parser, lint, typecheck, and production build after implementation.
- [ ] Walk the draft and submitted Contractor views in English and Arabic.
- [ ] Independently review financial-envelope containment and exact source tuples.

No tests, validators, lint, typecheck, build, or browser walkthrough was run during implementation.
