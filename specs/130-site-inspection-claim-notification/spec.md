# Notify eligible Site Engineers about newly submitted inspections

## Status and sources

- **Parent:** E-02 / BA-E02 claimable Site inspection queue. This is a notification slice, not completion of E-02.
- **Authority:** current Site contract and grant interfaces, `RecordSiteNotification`, and the approved in-app notification categories. The existing task matrix records that an inspector notification is missing.
- **Current implementation:** Contractor submission creates an immutable `submitted` inspection, audit, receipt and outbox event. Eligible appointed Site Engineers can later claim it from the FIFO queue. The queue is visible, but submission does not notify eligible inspectors.
- **Current revision:** local worktree `codex/site-grade-d-arabic`; preserve unrelated edits.

## Goal

When a Contractor successfully submits an inspection request, create one in-app `assigned` notification for every currently eligible Site Engineer in the current appointed Execution Consultant company or companies, limited to the request discipline. Replayed commands must not create another alert.

## Data and acceptance identity

- **API regression fixture:** use `tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`, especially `seedClaimableSiteInspection()` and the existing inspection submission command test. It creates the Active/Available Contract, current completed handover, awarded Contractor, appointed Consultant, exact work item/drawing/evidence and current `site.ir.claim` / `site.ir.submit` grants. The submission scenario adds a discipline-mismatched Engineer and a separately authorized but unappointed Consultant company; rollback coverage injects a notification insert failure.
- **Notification data:** the request's immutable inspection ID, business version, project/Contract, submission event ID, discipline and `submitted` state. The app creates the notification inside the same MySQL transaction as the receipt/audit/outbox and links to `/dashboard/site/inspections/{inspectionId}` with project/Contract context; retrying the same idempotency command replays without re-notifying.
- **Browser identities:** local synthetic identities are created by `LocalSiteAcceptancePreviewSeeder`: `preview.consultant@example.test` for the Site Engineer and `preview.contractor@example.test` for the Contractor Site Manager. Password is the private local `SITE_PREVIEW_PASSWORD`; do not store its value in repository docs. The current preview Contract is intentionally locked, so authenticated browser acceptance requires a separate valid Active/Available synthetic Contract and must not bypass handover.
- **No external effects:** notifications are persisted in the Site in-app inbox only. SMTP and background email delivery remain disabled.

## Acceptance criteria

1. After a successful first submission, each active execution-appointed account with current contract/discipline-scoped `site.ir.claim` and `execution-site-engineer` authority receives one `assigned` notification for that exact inspection.
2. Accounts in an unappointed company, revoked/inactive accounts, wrong-discipline engineers, non-engineer roles, and grants outside the exact Contract receive no notification and cannot read one by guessing its ID.
3. The notification binds exact project, Contract, recipient, discipline, `site.ir.claim`, and the submitted inspection detail path. Inbox reads recheck the current grant and appointment; a revoked grant or appointment hides it.
4. All eligible notifications commit atomically with the submitted inspection and existing receipt/audit/outbox. A rolled-back submission leaves no notification; an exact command replay creates no duplicates.
5. A failed/rejected submission creates no notification. Existing Contractor, Owner and Consultant notification behavior remains unchanged.
6. No email, SSE/WebSocket, new permission, API route, database schema, payment, quantity, grading, or SLA behavior is introduced.

## Implementation boundary

The Site module must not read Contracts-owned `execution_appointments` directly. Extend the published `SiteContractSourceReader` with a read-only active Execution appointment company projection, then use `ScopedAccessGrantRepository::activeCandidateCustomerAccountIdsForContractAction` plus `ScopedAccessPolicy` to resolve current role, permission, scope, appointment and discipline. Store notifications through the existing `RecordSiteNotification` service.

## Expected files

- `apps/api/app/Modules/Contracts/Repositories/Contracts/SiteContractSourceReader.php`
- `apps/api/app/Modules/Contracts/Repositories/Eloquent/EloquentSiteContractSourceReader.php`
- `apps/api/app/Modules/Site/Services/SubmitSiteInspection.php`
- `apps/api/app/Modules/Site/Services/ListSiteNotifications.php`
- `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`
- `apps/api/tests/Feature/Payments/SiteGradeAcceptedQuantityIpcJourneyTest.php` (interface adapter only)
- This task spec/checklist and the BA-E02 verification row in `specs/008-site-contracts/verification.md`.

## Deferred bulk verification

- [ ] Run the focused Site submission/notification tests, then the complete API feature file serially against isolated MySQL.
- [ ] Verify exact one-recipient-per-eligible-account behavior, discipline filtering, revoked grant/appointment denial, rollback atomicity and idempotent replay.
- [ ] Verify Site OpenAPI/route inventory unchanged; no public API route is added.
- [ ] Run PHP formatting/static analysis and `git diff --check` in the bulk verification phase.
- [ ] Walk Contractor submission and Consultant inbox in English/Arabic once an Active/Available synthetic Contract is available. The current preview Contract remains locked.
- [ ] Keep E-02 In Progress pending the rest of its SLA/queue acceptance and Owner review.
