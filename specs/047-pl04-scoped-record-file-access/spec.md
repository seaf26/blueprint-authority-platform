# PL-04 — Scoped records and exact-file access

## Purpose

Enforce current company and workflow authorization whenever a caller reads a protected record or streams one exact immutable file. A guessed identifier from another company or project must disclose neither record metadata nor bytes, and denied reads must not create download audit events.

## Sources of truth

- Notion task PL-04, including its Done criteria, dependencies, gates, and decisions.
- Accepted contracts under `contracts/openapi/`, `contracts/schemas/`, and `contracts/fixtures/`.
- The existing PL-04 partial-scope brief at `brief.md` and the approved delivery choice recorded in `specs/019-controlled-evidence-contracts/pl04-delivery-decision.md`: authenticated exact-file API stream, current owning-workflow policy, one file per request; no bulk export or signed URL.
- Current module interfaces and implementations in ControlledEvidence, Projects, Design, Tender, and Site.

## Scope

Complete the existing exact-file and record-read boundary across implemented workflows. Keep each module responsible for its own owning-record lookup. ControlledEvidence provides immutable file-version metadata and stream completion; the owning module decides whether that exact file version is currently attached to the requested record and whether the actor may read it.

Include currently implemented private-file paths for Project documents, Tender issued/prequalification/bid files, and Site inspection, RFI, NCR, meeting-action, report-photo, drawing, and team-CV evidence. Include the already implemented Design drawing and upload-replay scoped lookups. Add no new notification inbox, bulk export, signed URL, provider/viewer integration, or new business permission without an approved contract. This slice also locks one existing Site inbox policy regression: the single-notification read command must bind the notification to its recipient account as well as its exact project and contract scope.

This bounded regression slice exercises one already-supported denial: an unappointed foreign execution-consultant attempt to stream a pinned daily-report photo. It also locks the existing Tender policy that a rival Contractor's exact-Tender evaluation grant cannot disclose a qualified Contractor's sealed technical evidence or named team CV without the configured Owner evaluation role and committee membership. This slice does not widen the PL-04 access matrix or add a new policy.

## Existing implementation observed

- `PrivateEvidenceDelivery` and `PrivateEvidenceStreamCompletion` provide byte streaming and completion/audit handling.
- Project, Tender, and Site expose exact-file controllers and owning-record-specific repositories.
- The two routes in this slice are authenticated `GET` endpoints: `site.inspections.evidence.download` and `site.daily-reports.photos.download`. An inaccessible result is deliberately concealed as a `404`: `INSPECTION_EVIDENCE_NOT_FOUND` for inspection evidence and `REPORT_PHOTO_NOT_FOUND` for a report photo. The response returns before a delivery is created, so it returns no file name, media type, bytes, or storage locator.
- Inspection evidence is not governed by a blanket company rule. `DownloadSiteInspectionEvidence` first requires an active Site contract with an available Site activation, current contract/version/project linkage, and a completed current handover. It then requires either the current scoped inspection read to authorize the actor or the contractor-only Grade C/D dispute-context read to authorize the actor. The ordinary inspection read allows only: the awarded-company account that submitted the inspection and currently holds the matching `site.ir.submit` contract grant/role/context; the currently appointed execution consultant who holds the inspection claim and a matching Grade A/B/C/D permission; or the current contractor/consultant NCR paths with their matching permissions. The dispute path is separately limited to the awarded company, `contractor-site-manager`, and a matching `site.ir.dispute` grant.
- Inspection membership is two-stage and exact. The requested FileVersion ID must be exposed by the authorized scoped read (or the exact contractor dispute context), then must match an `evidence_refs` entry whose owner is `inspection-request`, the requested inspection ID, and a positive immutable business version. `findOriginalVersionForOwner` additionally binds the version to the contract project, awarded company, contract ID, inspection ID, and that immutable version.
- Daily-progress report photos are also not governed by a blanket cross-company denial. `ReadScopedDailyProgressReport` permits either the owner-company account with a current exact-contract `site.daily-report.read` grant, or a non-owner company with both a current active execution appointment for that project/contract and the same matching current contract grant. The normal scoped-grant policy additionally requires active account and company status, a matching role/company/permission/scope, request phase and record-state restrictions, and (when required) the current appointment. A grant-shaped request from an unappointed external company is not sufficient.
- Daily-photo membership is exact: the requested FileVersion ID must occur in the report content's `photoFileVersionIds`, and `findOriginalVersionForOwner` must bind it to the report project, the report author company, owner type `daily-report-photo`, the exact report ID, report business version, and contract ID.
- Both services open private storage and append the `*.download.started` audit only after all authorization and immutable-membership checks pass; completed audits are recorded only after the controller's stream-completion check. Denied requests therefore create neither started nor completed audit rows in `site_audits`.
- Tender bid CV and technical-document delivery is limited to a current member of the published Tender's evaluation committee who also passes `tender.evaluation.score` for the exact Tender scope and the configured Owner `owner-technical-evaluator` role. A Contractor's Tender grant does not substitute for that committee membership. The controllers conceal every non-ready result as `404 TEAM_CV_NOT_FOUND` or `404 TECHNICAL_BID_NOT_FOUND`; their `tender_package_audits` started/completed actions are appended only after that authorization, current qualified-bid, immutable-file, and private-storage path succeeds. The focused rival-Contractor regression catches authorization that accepts a contract-shaped evaluation grant while ignoring the Owner role and committee-member bindings.
- The existing daily test contains only storage availability, while the Tender issued-document fixture already creates a synthetic registered bidder, qualified bid evidence, and private-file assertions. This slice extends only the daily test-owned fixture with the denied actor and exact record described below; it does not assert a speculative bypass or change production code.
- The full PL-04 acceptance still requires two-organisation coverage across relevant record/file reads and any notification/export surfaces that receive approved contracts. No such unapproved surfaces are introduced here.

## Approved exact-file delivery implementation

The earlier export-only boundary was superseded by the approved delivery choice: one authenticated, policy-scoped byte stream for one exact FileVersion. The API route accepts only its exact project and FileVersion path plus owning-record type/ID, immutable business version, and optional contract ID. It rechecks the existing `design.evidence.export` permission and exact original-file scope, conceals unavailable sources, and records append-only start/completion events. Completion requires the full byte count. The same-origin BFF uses the signed-in local session and forwards only safe no-store octet-stream headers. Bulk export, signed URLs, provider links, storage locators, and Tender-scoped/financial files remain outside this route.

This API is a narrowly approved file-delivery contract; it does not settle broader export or record-read policy and does not satisfy PL-04's full acceptance by itself.
- The existing Site inbox read route is `POST /api/v1/contracts/{contractId}/site/notifications/{notificationId}/commands:read`. Its authorization must require the current actor to be the target notification's recipient, with that notification bound to the requested current project and contract; a current exact-contract grant for a different active account must not substitute for recipient-account binding. A guessed foreign recipient notification receives the workflow's concealed `404` response, and the route must not mark the target read or otherwise mutate it. The existing fixture/service does not establish a separate read-audit assertion, so this regression asserts no notification mutation rather than inventing an audit channel.

## Synthetic data

The tests use only test-created Companies, CustomerAccounts, login identities, current scoped grants, Projects, active Site Contracts, report/bid records, exact immutable evidence references, and fake private-storage bytes. Do not use production data, real credentials, external storage, or provider calls.

- Daily-report fixture (`DailyProgressReportTest`): an active owner company/account creates the Project and active/available Site Contract; an awarded-company author creates an issued report whose `content.photoFileVersionIds` contains one immutable `daily-report-photo` FileVersion bound to that report and Contract. A separate active Consultant company/account/login receives a syntactically current contract-scoped `site.daily-report.read` grant but has no `execution_appointments` row. That unappointed foreign Consultant requests the exact report-photo route. This proves the missing appointment rather than treating every external company as forbidden.
- Daily exact denial: `GET /api/v1/contracts/{contractId}/site/daily-reports/{reportId}/photos/{fileVersionId}` returns `404` with `error.code` `REPORT_PHOTO_NOT_FOUND`, the ordinary concealed error/meta JSON shape, and no `Content-Disposition` delivery header or bytes. It leaves zero `site_audits` rows for `site.daily-report.photo.download.started` and `site.daily-report.photo.download.completed` for the report.
- Tender rival-access fixture (`TenderIssuedDocumentsReadTest`): the existing qualified Contractor registration supplies the target bidder context. A small test helper reuses the technical-assessment workflow to add that Contractor's sealed bid, current technical evidence, named team-CV evidence, current published-Tender evaluation configuration, and a configured Owner `owner-technical-evaluator` evaluation-committee member with the matching exact-Tender `tender.evaluation.score` grant. A distinct active rival Contractor user/account/login receives a grant-shaped current exact-Tender `tender.evaluation.score` grant, but has neither the Owner role nor evaluation-committee membership. The rival requests the exact target `GET /api/v1/tenders/{tenderId}/bids/{bidId}/team-members/{memberId}/cv` and `GET /api/v1/tenders/{tenderId}/bids/{bidId}/technical-document` routes. They return concealed `404` errors `TEAM_CV_NOT_FOUND` and `TECHNICAL_BID_NOT_FOUND`, respectively, without a `Content-Disposition` header or either exact stored evidence body, and create no matching `tender_package_audits` `tender.bid-team-cv.download.started`/`.completed` or `tender.technical-bid.download.started`/`.completed` records.
- Site inbox recipient-binding fixture (`SiteRfiTest`): the existing RFI assignment workflow creates an unread `assigned` notification for the execution engineer with the exact Project and Contract. A distinct active rival Consultant company/account/login receives an operational subscription, a current active execution appointment for that same Project/Contract, and a current exact-contract `site.rfi.receive` grant. The rival posts exactly once to `POST /api/v1/contracts/{contractId}/site/notifications/{notificationId}/commands:read` using the notification ID addressed to the execution engineer. The response is the concealed `404`; the target remains unread and its persisted row is otherwise unchanged. No separate audit assertion is added because the existing notification fixture/service does not establish a read audit side effect.

## Acceptance criteria

1. The inspection-evidence route discloses one immutable FileVersion only after the current owning-workflow authorization and exact `inspection-request` reference/owner/version checks pass.
2. The daily-progress-report-photo route discloses one immutable FileVersion only after the current owner or genuinely appointed, currently granted execution-consultant authorization and exact `daily-report-photo` reference/owner/version checks pass.
3. The daily-photo foreign-consultant denial asserts `404 REPORT_PHOTO_NOT_FOUND`, no delivery header or bytes, and no `site.daily-report.photo.download.started` or `.completed` audit.
4. The rival-Contractor bid-file denials assert `404 TEAM_CV_NOT_FOUND` and `404 TECHNICAL_BID_NOT_FOUND`, no `Content-Disposition` header or stored evidence bytes in either response body, and no corresponding Tender started/completed audit after the focused fixture establishes the target bid and explicit evaluation-configuration state.
5. The matrix must not treat every external company as forbidden: the daily-photo allowed path requires an actual current execution appointment plus a matching grant; inspection authorization remains limited to its stated submitter, claimant/consultant, NCR, or contractor dispute workflows.
6. Existing success semantics remain: exact bytes only, private/no-store caching, `nosniff`, and completion audit only after full successful stream completion.
7. Design drawing-revision evidence includes the verified opened-byte count as `Content-Length`, consistent with its stream-completion audit and declared response contract.
8. Assigned Design transmittal file delivery includes the verified opened-byte count as `Content-Length`; the assigned reviewer can stream the exact issued file and completion is audited after the full stream.
7. No API response, permission vocabulary, schema, migration, financial behavior, email behavior, or external provider behavior changes in this slice.
8. The existing Site inbox single-notification read command rejects a same-contract, otherwise current rival account when the notification is addressed to a different recipient; the concealed response leaves the target unread and unchanged.

## Owned files for this slice

- `specs/047-pl04-scoped-record-file-access/spec.md`
- `apps/api/tests/Feature/Site/SiteRfiTest.php`
- `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`

## Execution checkpoint

- Current checkout: `codex/site-grade-d-arabic` at `5470a1d` with a heavily modified existing worktree; unrelated edits are preserved.
- Required contract: PL-04's approved one-file authenticated stream decision and current RFI/ControlledEvidence schemas.
- Next dependency: run focused and bulk verification after the owner lifts the present no-verification instruction.

### PL-04 team-CV source checkpoint — 2026-11-09

The existing exact Site team-CV stream now requires the current Contract to be
`Active` and Site-activated as `Available`, and independently requires the
reader's active company type to be `Consultant` before the existing exact
execution-review grant, appointment, immutable team-CV owner/version, and
private delivery checks. A synthetic rival Contractor with a guessed change ID,
grant-shaped execution role, and appointment is concealed without a delivery
audit; an unavailable Site activation also conceals the file from the assigned
Consultant. The fixture does not broaden any role, grant, attachment or export
contract. PL-04 remains In progress.

## Deferred verification checklist

- [ ] `cd apps/api && php artisan test tests/Feature/Site/DailyProgressReportTest.php` for the foreign unappointed-consultant photo denial.
- [ ] `cd apps/api && php artisan test tests/Feature/Site/SiteRfiTest.php` for the Site inbox recipient-account binding denial.
- [ ] `cd apps/api && php artisan test tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` for the rival-Contractor CV and technical-document denials.
- [ ] `cd apps/api && php artisan test tests/Feature/Site` for the Site feature group, serially against the isolated MySQL test database.
- [ ] `cd apps/api && php artisan test tests/Feature/Tender` for the Tender feature group, serially against the isolated MySQL test database.
- [ ] `cd apps/api && php artisan test` for the full API suite.
- [ ] `cd apps/api && vendor/bin/pint --test` and `cd apps/api && vendor/bin/phpstan analyse`.
- [ ] `git diff --check` from the repository root.
- [ ] Review the route-specific 404 response codes, non-disclosing shapes, and started/completed audit counts for an allowed request, the foreign unappointed-consultant daily-photo request, and the rival-Contractor Tender CV/technical-document requests.
- [ ] Keep PL-04 In progress until the remaining cross-company route matrix, PL-04 routes/criteria, hosted delivery checks, unresolved notification/export gates, and Owner review are complete.

## Boundaries

No test, lint, static-analysis, typecheck, build, route, syntax, or diff command is run during this coding phase. Prices remain sealed; SMTP, signatures, payment effects, and production actions stay disabled.

The existing Site notification inbox is covered only for the established recipient-account binding on its single-notification read command; no notification attachment/download surface, new inbox policy, or new contract is supplied here. Bulk verification, bulk export, archive export, signed URLs, provider viewers, and export payloads are likewise explicitly out of scope under DEC-24. This slice alone does not complete PL-04 or authorize a Done status.
