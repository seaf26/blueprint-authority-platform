# PL-04 cross-company private stream denial regressions

## Brief

Keep route-level cross-company non-disclosure coverage explicit for three
exact-file stream families: Contract field documents, Site RFI attachments,
and Payments IPC evidence. Denied requests must not return document bytes or
private file metadata and must not produce a delivery-start or completion
audit. Preserve each module's current policy-scoped authorization and exact
FileVersion binding.

## Route and regression coverage

| Stream family | Exact route | Regression source | Denial boundary |
|---|---|---|---|
| Contract field document | `GET /api/v1/contracts/{contractId}/field-documents/{shopDrawingId}/content` | `apps/api/tests/Feature/Contracts/ContractFieldDocumentRegisterTest.php::test_field_drawing_stream_serves_only_current_approved_shop_file_and_stops_after_grant_revocation` | An active, appointed second Contractor with a valid exact-Contract `contract.read` grant guesses the awarded Contractor's current drawing. The response is opaque 404 with no bytes, file/FileVersion IDs, filename, media type, checksum, object/storage locator, or delivery headers; start/completion audit counts do not increase. |
| Site RFI attachment | `GET /api/v1/contracts/{contractId}/site/rfis/{rfiId}/attachments/{kind}/{fileVersionId}` | `apps/api/tests/Feature/Site/SiteRfiTest.php::test_rfi_attachment_download_requires_history_access_exact_reference_and_records_site_audit` | An active foreign Contractor with an exact-Contract `site.rfi.read` grant guesses the exact answer attachment. The response is opaque 404 with no RFI/answer/FileVersion/name/bytes disclosure or file headers; start/completion audit counts do not increase. |
| Payments IPC evidence | `GET /api/v1/contracts/{contractId}/ipc-versions/{ipcVersionId}/evidence/{evidenceKind}/{fileVersionId}` | `apps/api/tests/Feature/Payments/DownloadIpcPaymentEvidenceTest.php::test_payment_evidence_http_route_denies_rival_with_persisted_exact_contract_read_grant_before_file_or_audit_access` | The rival Contractor has a persisted active exact-Contract `contract.read` grant, and the concrete scoped policy confirms that grant permits the Project/Contract request in Active state. The route-injected service still denies at company binding before its scoped-policy check, installment, FileVersion metadata, or object-store bytes; no delivery audit record is written. The opaque 404 omits file/FileVersion IDs, filename, media type, checksum, object-version, storage-locator, disposition, and length fields. |

## Scope

The Contract route regression covers a persisted grant and appointment for a
second Contractor company; Site covers a persisted foreign-company exact
Contract read grant. Payments persists a rival-company exact-Contract grant
and verifies it through the concrete scoped policy, then asserts the route
denies before the route-injected policy check or private evidence access.

No production authorization, storage, route, OpenAPI, audit, or response
semantics changed.

This focused source slice does not close PL-04's full two-company matrix.
Broader Payments stream routes and runtime execution of all three route
regressions remain required.

## Deferred verification

Do not run tests or other runtime/static checks in this coding slice. Include
the three named regressions and the broader module suites in the coordinated
PL-04 API/MySQL verification. `git diff --check` is the only check for this
slice. PL-04 remains In Progress; do not update Notion or task status here.
