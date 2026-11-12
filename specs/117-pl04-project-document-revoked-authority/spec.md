# PL-04 subtask: Recheck project document authority at download

## Purpose

Prove that exact-file delivery rechecks current Owner authority on every request. A project document uploaded while the Owner has procurement permission must become inaccessible after that grant is revoked, with no file bytes, delivery headers, or delivery audit.

## Sources and dependencies

- Parent acceptance: `specs/047-pl04-scoped-record-file-access/spec.md`.
- Approved delivery choice: `specs/019-controlled-evidence-contracts/pl04-delivery-decision.md` (authenticated request-bound exact-file stream; no bulk export or signed URL).
- Existing route: `GET /api/v1/projects/{projectId}/documents/{documentId}/versions/{businessVersion}/files/{fileVersionId}/content`.
- Existing authority resolver: `DownloadProjectDocumentVersion` uses current project-scoped `tender.publish` authority with role `owner-procurement-manager`.
- Existing fixture and implementation: `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` and `apps/api/app/Modules/Projects/Services/DownloadProjectDocumentVersion.php`.

## Synthetic data and test identity

All records are created inside the feature test's `RefreshDatabase` transaction. No persistent local database account or browser login is required; the test authenticates the synthetic Laravel user with `Passport::actingAs($this->owner)`, not email/password credentials.

- Owner company `8f000000-0000-4000-8000-000000000001` (`Synthetic Owner`).
- Owner project `8f000000-0000-4000-8000-000000000002` (`Synthetic Project Documents`).
- Owner account `8f000000-0000-4000-8000-000000000003` (`Synthetic Procurement Manager`), linked to the factory-created `$this->owner` user.
- Project-scoped grant `8f000000-0000-4000-8000-000000000006`, initially active with role `owner-procurement-manager` and permission `tender.publish`.
- Document `8f000000-0000-4000-8000-000000000004`, command `8f000000-0000-4000-8000-000000000005`, kind `boq`, title `Bill of quantities`, file `boq-v1.pdf`, and synthetic body `synthetic BOQ contents`.
- The normal upload creates the exact FileVersion and private local object. The test revokes the grant after upload and before requesting that FileVersion.
- Test-owned source data lives in `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php`; `Storage::fake('local')` prevents external storage use.

## Acceptance criteria

1. With the initial active grant, the synthetic Owner can upload a BOQ and obtain its registered FileVersion ID.
2. After that same grant is revoked and its permissions cleared, requesting the exact project/document/business-version/FileVersion route returns the concealed `404 PROJECT_DOCUMENT_NOT_FOUND` result.
3. The denied response has no `Content-Disposition` header and does not contain the synthetic document body.
4. The denied request creates zero rows in `project_document_content_delivery_audits`, including no started or completed delivery.
5. No production behavior or API contract changes are needed if the current implementation passes this regression.

## Files

- `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php`
- This spec's `spec.md`, `plan.md`, and `tasks.md`.

## Deferred verification

- Do not run this test during the coding phase.
- In the planned bulk verification phase, run `cd apps/api && php artisan test tests/Feature/Projects/ProjectDocumentRegisterTest.php` against the isolated MySQL test database, then include it in the serial API suite.
- PL-04 remains In Progress until its complete access matrix, contracts, required runtime evidence, and Owner review pass.
