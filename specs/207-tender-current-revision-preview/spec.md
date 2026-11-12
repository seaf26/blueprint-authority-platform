# Tender current technical revision preview

## Task alignment

- **Task slice:** T-04 / W-04: evaluators must be able to inspect the current submitted technical file, including a Contractor's accepted technical revision.
- **Parent workflow:** sealed Tender bid submission and technical evaluation.
- **User-visible behavior:** the existing in-page technical document preview loads the exact current technical submission.
- **Boundary:** financial envelope bytes, amounts, and opening remain unavailable.

## Source defect and implementation

The technical-document delivery service selected `revision.technical_file_version_id` when the bid had a current revision, but validated that file using the original bid's version-1 FileVersion owner tuple. Revision files are stored as exact Tender-scoped originals owned by `tender.bid`, the sealed bid ID, the current bid business version, and evidence kind `sealed-bid-revision-technical`. Valid current revisions were therefore concealed as unavailable.

The service now validates:

- unrevised submissions against the exact Tender/project/company scope, bid owner, version 1, and `sealed-bid-technical` evidence kind; or
- revised submissions against the exact Tender/project/company scope, bid owner, current revision business version, and `sealed-bid-revision-technical` evidence kind.

If the revision head and selected revision file/version do not form a complete current tuple, delivery fails closed. Existing committee assignment, qualification, published-package, private byte-stream, audit, and financial-containment rules remain in force.

## Synthetic source and acceptance identity

- **API regression:** `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` seeds a synthetic qualified bid and assigned committee member, submits one synthetic technical revision, then requests the technical stream as that evaluator and asserts that the delivery audit names the exact revised FileVersion.
- No local credentials, live records, or persistent seed data are needed for this feature source.

## Acceptance criteria

1. An assigned evaluator on the current published package can stream the unrevised technical file only when it matches its exact original owner tuple.
2. After an authorized technical revision, the stream resolves the current revision file and validates its exact owner tuple and current bid business version.
3. A stale, foreign, malformed, or mismatched revision FileVersion remains concealed and cannot be substituted for the current file.
4. Delivery remains private, no-store, byte-counted, and audited; completion is recorded only after the exact stream completes.
5. The technical review workspace continues to omit financial-envelope contents and amount data.

## Deferred bulk verification

- [ ] Run focused Tender stream and revision lifecycle API/MySQL regressions.
- [ ] Run route/OpenAPI and controlled-evidence contract checks after the implementation batch.
- [ ] Walk the reviewer preview in English and Arabic with a synthetic current revision.
- [ ] Independently review exact-version, tenant, and sealed-financial boundaries.

No tests, validators, lint, typecheck, build, migration, database command, or browser walkthrough was run for this coding slice.
