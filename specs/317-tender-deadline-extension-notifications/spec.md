# T-04 / PL-16 Tender deadline extension notices

## Brief

When an Owner Procurement Manager extends the bid deadline, notify the registered Contractor representative through the existing persistent in-app Project Notifications inbox. The Contractor can follow the notice to the exact Tender status page and see the current deadline there.

No email, external communication, bidder list disclosure, reason text, price, financial-envelope content, or opening data is added.

## Source and boundaries

- The existing `ExtendTenderDeadline` command appends an immutable, versioned deadline and commits its audit and workflow outbox records atomically.
- Each registered Tender company has an explicit `representative_customer_account_id`; use only that account as its in-app recipient.
- The recipient must remain the exact registered company representative, an active customer account, and currently authorized for `tender.status.read` on the exact published Tender as `contractor-estimator`.
- Re-resolve the exact Tender, project, registration, representative, deadline record/version, and current grant when inserting and whenever the notice is listed, opened, or marked read.
- Revoked authority, inactive account/company, superseded registration, closed/unavailable Tender, or mismatched deadline version suppresses the notice from current reads. Do not widen authority or reveal recipient identities.
- The fixed notice contains no reason or deadline value; clicking it opens `/dashboard/tenders/{tenderId}/status`, where the account can read the currently authorized status projection.
- The feature uses the existing persistent in-app notification store and stream. It does not send email or create a separate notification table.

## Acceptance

1. A valid deadline extension creates one persistent notice for each currently authorized registered Contractor representative, in the same database transaction as the immutable extension and outbox event.
2. An identical command replay does not create a second deadline record or notification; deduplication is event/recipient scoped.
3. Only the exact current representative with current active Tender status authority can list/open/read the notice. Revocation, remapping, registration change, stale source, and cross-Tender/project access fail closed.
4. The source event stays bound to the exact deadline record ID and business version; the safe fixed target is the exact Tender status route.
5. The Contractor sees the notice in English and Arabic on the Tender status screen. The notice stream updates the panel without a full reload; marking it read uses the existing CSRF-protected command.
6. Owner and Contractor status projections, deadline command schema, sealed financial boundaries, and email state remain unchanged.

## Regression source

Extend `TenderAddendumBidRevisionTest` with synthetic registered representative accounts and current Tender grants. Cover successful notice creation, idempotent command replay, exact target/code, and suppression after authority or representative changes. Extend the dashboard-data and notification-panel source regressions for strict target validation, stream updates, and EN/AR labels.

Do not run tests in this coding batch. Include the API/MySQL transaction and revocation cases, web decoder/panel cases, OpenAPI/route inventory, and Contractor EN/AR browser journey in the final bulk verification.

## Dependencies and remaining gate

No new product decision is needed: the registration already names its representative, the status read permission/role already gates the destination, and in-app notifications are an approved channel. T-04 and PL-16 remain open until the full bulk checks, independent review, and owner review pass.
