# T-03 / PL-16 Tender addendum issued notices

## Brief

When an Owner Procurement Manager publishes a Tender addendum, notify each currently eligible registered Contractor representative through the persistent in-app Project Notifications inbox. The notice opens the Tender's issued documents workspace, where the recipient can review the exact published addendum and acknowledge it.

No email, external delivery, bidder list disclosure, authored response text, file metadata, price, or financial-envelope content is added.

## Source and boundaries

- The addendum publication transaction already writes the immutable addendum, exact file-version pins, registered-company audience snapshot, audit record, and workflow outbox event. Notices use that same outbox event ID and transaction.
- At issue time, only the explicit representative account on a company registration captured in `tender_addendum_recipients` is considered. The recipient must be an active Contractor account and currently have `tender.documents.read` as `contractor-estimator` on the exact published Tender.
- The notice source is the exact immutable addendum record and business version. Its resolver rechecks the addendum, project, published Tender, immutable company audience snapshot, current registration representative, account/company, and current scoped permission on every list/open/read.
- A changed representative, revoked grant, inactive account/company, missing snapshot, or inaccessible Tender suppresses the notice. No company identity or recipient list is exposed to other bidders.
- The fixed notice targets `/dashboard/tenders/{tenderId}/documents`; the issued-documents projection remains authoritative for exact versions and acknowledgement. The notice itself does not grant document or acknowledgement access.
- The existing persistent in-app notification store and stream are reused. Email delivery remains paused.

## Acceptance

1. A new addendum writes one deduplicated notification per currently authorized registered Contractor representative in the same transaction as the addendum and outbox event.
2. Publication replay does not create duplicate addenda or notifications.
3. Notices resolve only for the exact current representative with active Contractor identity and current `tender.documents.read` authority on the exact Tender; revoked or remapped recipients disappear from list/open/read.
4. Each notice is bound to the exact addendum ID and version, and links only to the safe Tender issued-documents route.
5. The Contractor documents workspace displays the notice in English and Arabic using the existing inbox, stream, and read controls; opening it presents the existing exact-version documents and acknowledgement workflow.
6. No authored clarification response, file reference, bidder list, bid, amount, financial-envelope content, or email is disclosed.

## Regression sources

Extend the synthetic Tender addendum lifecycle case to assert a notice for the exact registered representative, source, code, target, and replay deduplication, and no notice for another recipient without current authority. Extend strict Web decoder and notification-panel source coverage for the exact `/documents` target and EN/AR copy. Do not run tests in this coding batch; include these regression sources in the final bulk verification.

## Dependencies and remaining gate

No new product decision is required: the immutable addendum audience snapshot, registration representative, `tender.documents.read` scope, and in-app notification channel already exist. T-03, PL-16, and W-05 remain open until bulk verification, independent review, and owner review pass.
