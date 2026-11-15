# PL-04 scoped record and file lookup — verification

**Status:** Partial implementation is ready for Seaf's review. PL-04 remains in progress and BA-C03/BA-C07 are not marked complete.

## Exact-file stream implementation checkpoint — 2026-11-10

The previously recorded delivery decision is now implemented as an authenticated exact-file stream, with no bulk export or signed URL. This checkpoint supersedes the earlier statement that an approved HTTP delivery contract was still required; it does not close PL-04.

- Added `GET /api/v1/projects/{projectId}/evidence/{fileVersionId}/content`, requiring the exact owning-record type, ID, business version, and optional contract ID. The existing current `design.evidence.export` grant is rechecked, and guessed/mismatched source tuples are concealed.
- Only original, non-replaced, non-Tender-scoped FileVersions are eligible. The stream is `application/octet-stream`, private/no-store, and `nosniff`; object storage IDs and locations remain internal.
- Added append-only started/completed delivery audit rows. A completion record is appended only after the emitted byte count matches the expected file size and the connection remains open.
- Added the same-origin session BFF route, which validates the source tuple, uses the current session token, and forwards a safe private byte stream.
- Added API and web regression sources for exact bytes and audit completion, Tender-scope concealment, malformed BFF source tuples, and response/header requirements. These sources have **not** been run.
- The migration, API feature source, BFF, and OpenAPI have not been executed or validated in this checkpoint. PL-04 remains partial pending the final bulk pass, independent review, and the wider two-organisation acceptance criteria.

## Export-access checkpoint — 2026-10-26

**Brief:** PL-04 export access only; ownership is the Controlled Evidence export DTO/service/repository seam and its feature test. The controlling contracts are this PL-04 brief and the existing Controlled Evidence export fixture/schema. The current revision is the uncommitted `feature/dashboard-login-action-gates` workcopy. The next dependency is an approved HTTP export request/response and delivery/audit contract.

### Implemented

- Added `ScopedEvidenceExportRequest` and `ExportScopedEvidenceFileVersion`: an internal-only seam that resolves an immutable source only after the current Passport customer has a live `design.evidence.export` grant for the exact project, company, and optional contract scope.
- Added the repository's exact-version query. It requires the requested project, caller company scope (or an explicitly project-wide file), owning record type/id, business version, original lifecycle, and no replacement. Foreign guesses return `null`; neither bytes, a URL, a storage locator, a public route, nor an export response payload were added.
- Added approved-role two-company feature coverage: an `owner-auditor` grant lets Company A resolve its authorized exact version; Company A cannot obtain Company B's guessed file version or a guessed Project B version; mismatched contract, record, and business version, revoked grant, and expired grant also return no metadata.

### Checks

| Check | Result |
|---|---|
| TDD red run: `php artisan test tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php` | Failed as expected: target export service did not exist (5 errors) |
| TDD green / focused export test | Passed: 8 tests, 12 assertions |
| Focused Controlled Evidence + Design features | Passed: 91 tests, 742 assertions |
| Full API suite: `php artisan test` | Passed: 176 tests, 1,056 assertions |
| Full API static analysis: `composer analyse` | Passed: 0 errors |
| Full API style check: `composer format:check` | Passed |
| Controlled Evidence contract test: `node --test scripts/validate-controlled-evidence.test.mjs` | Passed: 8 tests |
| Repository contract validation: `npm run validate` | Blocked: 3 existing `pl-01-coverage` Tender evidence operation mismatches (`EV-TENDER/BA-T09#1`, `#3`, `#4`) |
| `git diff --check` | Passed (no output) |

No Docker/MySQL service was available (`docker compose ps` and `docker ps` returned no running service), so database integration and lock/concurrency behavior remain unverified; the API tests use SQLite.

### Deliberate limit and next dependency

The Controlled Evidence fixture distinguishes export authorization but does **not** define an HTTP route, request payload, response payload, artifact/manifest model, delivery adapter, or audit event for runtime export. Accordingly this change deliberately exposes only the strongest existing internal authorization seam. An approved export API/delivery-and-audit contract is required before a controller, bytes, signed/private delivery, or an external export result can be implemented. PL-04 remains in progress and is not eligible to be marked Done.

## Implemented

- Design drawing lookup now requires both `projectId` and `drawingId` in the repository query. Read, reserve, upload, and attach services no longer fetch a drawing by global ID and compare its project afterward.
- Controlled Evidence upload-receipt replay and FileVersion-by-ID resolution now require one `ScopedFileVersionLookup`: project, uploader account, uploader company, optional company scope, owning record, and exact business version.
- A global command-ID collision check returns only a boolean. A different scope receives a generic denial with no receipt, file ID, or metadata. Same-scope unchanged retries still return the original result; changed same-scope input still conflicts.
- A caller authorized on one project cannot read or reserve a guessed drawing ID belonging to another project. No revision, audit, outbox, or file effect is created.

## Checks

| Check | Result |
|---|---|
| Focused Controlled Evidence and Design tests | Passed: 37 tests, 246 assertions before final refactor; final full suite includes these tests |
| Full API suite | Passed: 149 tests, 758 assertions |
| PHPStan | Passed: 0 errors |
| Pint format check | Passed |
| `git diff --check` | Passed (no output) |

The API tests use SQLite. MySQL behavior was not verified. No migrations changed, and no public contract shape changed in this slice, so no database migration or contract regeneration was required.

## Still required by PL-04

- No notification inbox/read or export endpoints exist yet; they were not invented as part of this slice.
- No file-view/download route was added. The private Autodesk viewer adapter/provider remains unconfigured; there is no public object URL.
- The full PL-04 criterion still requires two-organisation denial coverage across all relevant records, attachments, notifications, and exports. This partial slice does not satisfy or close that task.
- The exact working tree remains local and uncommitted. No push, merge, deployment, or provider activation occurred.

## Current route-to-regression map — source-only PL-04 acceptance slice

This map records source coverage only. It is not execution evidence, does not advance task status, and leaves PL-04 In progress.

| Owning surface | Existing regression source | Two-company guessed-ID result |
|---|---|---|
| Project Document Register exact document content | `apps/api/tests/Feature/Projects/ProjectDocumentRegisterTest.php` | Covered: foreign file ID is concealed and no delivery audit is recorded. |
| Controlled Evidence exact stream and internal export resolver | `apps/api/tests/Feature/ControlledEvidence/ExportScopedEvidenceFileVersionTest.php` | Covered: foreign Company file/version metadata and exact-stream delivery are concealed. This is not a bulk-export endpoint. |
| Contract terms content | `apps/api/tests/Feature/Contracts/ContractTermsPreviewTest.php` | Added: a rival Contractor with a grant-shaped exact-Contract read receives `CONTRACT_NOT_FOUND`, no delivery header/body/metadata, and no start/completion audit. |
| Contract terms `HEAD` lifecycle | `apps/api/tests/Feature/Contracts/ContractTermsPreviewTest.php::test_head_contract_terms_stream_closes_private_stream_without_recording_completion` | Added: authorized implicit `HEAD` retains the private response headers, closes the verified stream, and records no completion event. Runtime execution remains deferred. |
| Contract programme source content and submit command | `apps/api/tests/Feature/Contracts/ContractProgrammeSourceDeliveryTest.php` | Added: a rival Contractor with a grant-shaped exact-Contract programme read receives `PROGRAMME_SOURCE_NOT_FOUND`, no delivery header/body/metadata, and no start/completion audit. Existing denied submit now also asserts no command receipt, audit, or outbox write. |
| Contract handover attachment and completion evidence | `apps/api/tests/Feature/Contracts/ContractSiteHandoverTest.php` | Covered for stale/wrong tuple, foreign project/company FileVersion, no delivery audit, and exact completion evidence. |
| Contract field-document stream | `GET /api/v1/contracts/{contractId}/field-documents/{shopDrawingId}/content`; `apps/api/tests/Feature/Contracts/ContractFieldDocumentRegisterTest.php::test_field_drawing_stream_serves_only_current_approved_shop_file_and_stops_after_grant_revocation` | Source includes an active, appointed second Contractor with a catalogue-valid `contractor-document-controller` exact-Contract `contract.read` grant; the guessed current drawing stream returns `FIELD_DRAWING_NOT_FOUND` with no bytes, file/FileVersion ID, filename, media type, checksum, object/storage-locator leakage, `Content-Disposition` or `Content-Length`, and no started/completed delivery audit. Runtime execution remains deferred. |
| Design drawing-revision evidence | `apps/api/tests/Feature/Design/DesignDrawingEvidenceDownloadTest.php` | Covered for foreign/rival Company, mismatched revision/file, revoked scope, no bytes, and no audit. |
| Design concept and assigned transmittal files | `apps/api/tests/Feature/Design/DesignDisciplineLeadAssignmentTest.php`, `apps/api/tests/Feature/Design/DesignTransmittalTest.php` | Source-only coverage adds structurally valid project-role grants from separate organisations. The concept case uses a Consultant `design-document-controller` grant but no Design appointment; the transmittal case uses an Owner `owner-technical-reviewer` grant, but that rival Owner is neither the project owner nor an assignee of the exact received transmittal. Both assert guessed FileVersion IDs return opaque 404s with no bytes, filename/FileVersion/object/storage-locator leakage, delivery audit, or record/outbox mutation. Runtime proof remains deferred. |
| Tender issued, prequalification, technical-bid, and team-CV evidence | `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`, `apps/api/tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` | Covered for rival Contractor, exact membership, concealed response, no bytes, and no delivery audit. |
| Selected Site evidence, photos, RFI attachments, meeting action evidence, and recipient-bound notification read | `apps/api/tests/Feature/Site/DailyProgressReportTest.php`, `SiteRfiTest.php`, `MeetingMinutesWorkflowTest.php` | Daily-report photo source now also creates a rival Contractor with an active exact-Contract `contractor-site-manager` `site.daily-report.read` grant and attempts to fetch the awarded Contractor's pinned photo. The rival receives the opaque 404 without bytes, file identifiers/name, delivery headers, or started/completed audit. RFI and meeting-action route cases remain listed below. `MeetingMinutesWorkflowTest::test_completed_action_evidence_download_rechecks_the_login_account_after_the_scoped_read` covers login remapping before exact FileVersion metadata, private-file metadata, object bytes, or delivery audit are accessed. These sources are deferred to bulk verification. |
| Manual Site NCR listing and evidence | `apps/api/tests/Feature/Site/SiteRfiTest.php::test_resident_engineer_can_raise_an_independent_manual_ncr_with_deadline_and_contractor_response`, `test_manual_ncr_evidence_download_requires_exact_record_membership_and_current_read_grant` | The source regression exercises both NCR listing and exact evidence download using Owner PM, administrator, and CEO grants at the Contract's Owner company. The implementation accepts the same Owner role set for listing and exact evidence downloads. A rival Contractor holding an otherwise valid exact-Contract `contractor-site-manager` `site.ncr.read` grant is denied both the NCR list and a guessed exact NCR FileVersion. The source checks no NCR/FileVersion/bytes/header disclosure and no additional started/completed delivery audit after an authorized download. Runtime execution remains deferred. |
| Inspection-request evidence stream | `apps/api/tests/Feature/Site/SiteRfiTest.php::test_rival_contractor_cannot_download_an_awarded_contractors_pinned_inspection_evidence` | Adds a rival Contractor with a catalogue-valid exact-Contract `contractor-site-manager` `site.ir.dispute` grant guessing a pinned awarded-Contractor inspection photo. It asserts opaque `INSPECTION_EVIDENCE_NOT_FOUND`, no bytes or identifying file metadata/storage locator in the response, no `Content-Disposition` or `Content-Length`, and no started/completed delivery audit. Runtime execution remains deferred. |
| Grade D NCR response evidence stream | `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php::test_contractor_site_manager_can_append_an_exact_evidence_response_to_a_grade_d_ncr` | Adds a rival Contractor with a live exact-Contract `contractor-site-manager` `site.ncr.respond` grant guessing the awarded Contractor's exact response FileVersion. The source requires an opaque 404 with no response/response-evidence IDs, bytes or file headers, and unchanged started/completed delivery-audit counts after an authorized full download. Runtime execution remains deferred. |
| Contractor drawing submission source | `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php::test_consultant_review_queue_exposes_only_current_submitted_drawings_with_live_scope` | Adds an active rival Contractor with a catalogue-valid exact-Contract `contractor-site-manager` `site.drawing.submit` grant guessing the exact submitted drawing FileVersion. The endpoint's Consultant review-queue gate rejects the non-appointed Contractor before object-store access. Assertions cover opaque 404 concealment, no drawing/FileVersion/object identifier or source bytes in the body, no `Content-Disposition` or `Content-Length`, unchanged object-store open count, and no additional started/completed preview audit. This covers the route's role/appointment boundary; it does not independently exercise a reviewer who passes the appointment gate but fails an exact-file owner check. Runtime execution remains deferred. |
| Contractor drawing review evidence | `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php::test_contractor_drawing_history_lists_consumed_negative_reviews_with_exact_versions_and_never_mutates` | Adds an active rival Contractor with a catalogue-valid exact-Contract `contractor-site-engineer` `site.drawing.submit` grant guessing a pinned awarded-Contractor review FileVersion. The awarded-company check rejects it before object-store access. Assertions cover the route's opaque `DRAWING_EVIDENCE_NOT_FOUND`, no review/FileVersion/object identifier or source bytes in the body, no file headers, unchanged object-store open count, and no extra started/completed preview audit. Runtime execution remains deferred. |
| Contractor drawing dispute evidence | `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php::test_contractor_drawing_history_lists_consumed_negative_reviews_with_exact_versions_and_never_mutates` | Reuses the active rival Contractor and its exact-Contract drawing-submission grant to guess the pinned dispute-evidence FileVersion. The appointed-Consultant review-queue gate rejects it before object-store access. Assertions cover opaque `DRAWING_DISPUTE_EVIDENCE_NOT_FOUND`, no dispute/FileVersion/object identifier or source bytes in the body, no file headers, unchanged object-store open count, and no extra started/completed preview audit. This is role/appointment-gate evidence, not an exact-owner failure after reviewer authorization. Runtime execution remains deferred. |
| Grade C correction follow-up evidence | `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php::test_grade_c_correction_evidence_download_is_bound_to_the_exact_follow_up_and_current_reader` | Adds an active rival Contractor with a catalogue-valid exact-Contract `contractor-site-engineer` `site.ir.submit` grant guessing the exact follow-up FileVersion. The scoped inspection projection rejects the non-submitter before exact FileVersion lookup, private-file metadata lookup, or object-store access; Mockery expectations guard each boundary. Assertions also cover opaque `INSPECTION_EVIDENCE_NOT_FOUND`, no inspection/FileVersion/filename in the body, no download headers, and no additional started/completed audit. Runtime execution remains deferred. |
| Site team-change CV | `apps/api/tests/Feature/Site/SiteTeamApprovalTest.php::test_assigned_consultant_can_download_the_exact_proposed_cv_and_delivery_is_audited` | Adds an active foreign Consultant with an exact-Contract `execution-site-engineer` review grant but no active Contract execution appointment. Appointment authorization denies the guessed CV before exact FileVersion lookup, private-file metadata lookup, or object opening; Mockery expectations guard each boundary. Assertions cover `TEAM_CV_NOT_FOUND`, no change/FileVersion/CV bytes in the body, no download headers, and no additional delivery audit. Runtime execution remains deferred. |
| Site RFI question/answer attachments | `GET /api/v1/contracts/{contractId}/site/rfis/{rfiId}/attachments/{kind}/{fileVersionId}`; `apps/api/tests/Feature/Site/SiteRfiTest.php::test_rfi_attachment_download_requires_history_access_exact_reference_and_records_site_audit` | Adds an active foreign Contractor with a catalogue-valid exact-Contract `site.rfi.read` grant guessing the exact answer FileVersion. The service requires the original submitting Contractor account; Mockery expectations assert denial before exact FileVersion lookup, private-file metadata lookup, or object opening. Assertions cover opaque `RFI_ATTACHMENT_NOT_FOUND`, no RFI/answer/FileVersion/filename/bytes in the response, no file headers, and no additional start/completion audit. Runtime execution remains deferred. |
| IPC payment evidence | `GET /api/v1/contracts/{contractId}/ipc-versions/{ipcVersionId}/evidence/{evidenceKind}/{fileVersionId}`; `apps/api/tests/Feature/Payments/DownloadIpcPaymentEvidenceTest.php::test_payment_evidence_http_route_conceals_a_rival_company_with_grant_shaped_authority` | A permissive scoped-policy mock accepts the exact `contract.read` Project/Contract request in Active state if consulted. The rival Contractor is denied by company binding before that check, installment pin, FileVersion, object-store, or audit read. The response asserts opaque 404 and absence of FileVersion/file IDs, filename, media type, checksum, object-version, storage-locator, disposition, and length fields. This is a route-injected grant-shape regression, not a persisted-grant database case; that and broader Payments route coverage plus execution remain open. |
| IPC payment evidence persisted-grant HTTP denial | `apps/api/tests/Feature/Payments/DownloadIpcPaymentEvidenceTest.php::test_payment_evidence_http_route_denies_rival_with_persisted_exact_contract_read_grant_before_file_or_audit_access` | Added: `RefreshDatabase` persists the rival Contractor company/account and active exact-Contract `contract.read` grant, asserts the row exists, and confirms the real scoped policy would authorize that exact request. The authenticated HTTP request still returns the existing opaque 404. A scoped-policy mock expectation on the service rejects any policy consultation, while repository/object-store/audit expectations reject installment pin, exact FileVersion metadata lookup, object opening, and audit writes. The response checks no file metadata or delivery headers. This source is unrun and does not claim runtime proof. |

The focused source slice for these three stream families is recorded in [spec 337](../../specs/337-pl04-cross-company-private-stream-denial/spec.md). It adds no route or OpenAPI operation. Contract field documents and Site RFI attachments use persisted foreign-company grants. Payments now has both the original grant-shape route case and a source-only DB-backed rival-grant route case; runtime execution and broader Payments route coverage remain open.

### Approved delivery boundary

The approved decision remains one authenticated, policy-scoped exact FileVersion stream per request. Bulk export, archive export, signed URLs, storage/provider URLs, and export payloads remain unavailable and are not added by this slice. The existing Controlled Evidence export resolver is an internal authorization seam, not a bulk-export API.

### Deferred verification

- [ ] Run the newly added Contract terms/programme source and Design cross-organisation concept/transmittal regressions with the coordinated API/MySQL PL-04 pass.
- [ ] Run relevant Contracts, Controlled Evidence, Projects, Design, Tender, Payments, and Site feature suites; then the full API suite, Pint, PHPStan, OpenAPI/route validation, and `git diff --check` in the final bulk pass.
- [ ] Close the remaining Contract field-document, Site attachment, and Payments HTTP two-organisation route matrix, then independently confirm the source cases at runtime before treating PL-04 as complete.

## Contract terms implicit HEAD closure — 2026-11-16

- **Gap:** `GET /api/v1/contracts/{contractId}/terms/content` also receives Laravel's implicit `HEAD` behavior, but its controller previously opened and started auditing the exact private file without explicitly closing the stream when Symfony suppressed the response callback. The other active exact-file controllers already close verified streams for `HEAD` and do not record completion.
- **Change:** preserve current authenticated Contract/read and exact pinned FileVersion resolution, headers, and GET streaming. For `HEAD`, close the verified stream before returning the response and make the callback a no-op; completion remains exclusive to a full GET stream.
- **Regression:** added a focused feature source asserting successful private headers, empty response body, closed stream, one authorized start, and no completion audit. Not run per the PL-04 coding-phase instruction.
- **Interface:** route inventory and OpenAPI remain unchanged; this closes an implicit HTTP lifecycle edge without adding a new public operation.
- **Remaining:** coordinated API/MySQL and route/OpenAPI verification, independent review, broader PL-04 matrix, hosted PHP-FPM/proxy verification, and Owner review remain outstanding. PL-04 stays In Progress.

## Payments persisted-grant HTTP denial source — 2026-11-16

- **Regression source:** added a database-backed HTTP case in `DownloadIpcPaymentEvidenceTest` with synthetic Owner and rival Contractor companies/accounts and an active exact-Contract `contract.read` grant persisted in `scoped_access_grants`. The real scoped policy is asserted to allow that exact request, then the route denies the rival by company binding before its policy check, installment pin, FileVersion metadata, private object opening, or audit write; assertions cover the opaque response and absence of file metadata and delivery headers.
- **Verification:** source only. No tests, database checks, lint, typecheck, build, browser, or contract validation were run; include this case in the agreed bulk pass.
- **Status:** PL-04 remains In Progress. This case covers the IPC payment evidence stream only and does not close broader Payments route coverage.
