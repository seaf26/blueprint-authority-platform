# Tender Prequalification Decision Notices

## Purpose

Notify the registered Contractor representative when the Owner records a prequalification decision, so they can return to the Tender qualification workspace and review their current status.

## Behavior

- Commit one typed, database-only `communications.project-notification.requested` intent in the same transaction as the decision and its source workflow event. The relay materializes the inbox row only after commit; no scheduler, email, provider, or real-time delivery is activated by this slice.
- Address only the account recorded as the current registration representative for that bidder company and Tender.
- Resolve the notice only while the published Tender, registered bidder, active representative account, and current `tender.prequalification.submit` grant remain valid.
- Bind the notice to the exact decision ID, Tender business version, and committed workflow event. A stale, mismatched, or revoked source must disappear from list, stream, open, and read operations.
- Show fixed English and Arabic copy and link to that Tender's prequalification workspace. Never include the decision reason, evidence, scores, competitor data, or financial information in the notification projection.
- Permit a current registered representative with a `tender.prequalification.submit` grant to list an empty or populated inbox without general `project.read`, so an already-open status page can receive the notice. Revalidate every notice with its own source resolver; this does not grant project access.
- Deduplicate at the consumer receipt and the existing source-event/recipient inbox key. Record a redacted materialized, suppressed, or invalid-intent delivery attempt in the Tender-owned delivery-attempt ledger. A failed database effect rolls its receipt back, so the relay retry remains available.

## Acceptance evidence to collect in bulk verification

- A synthetic Owner decision atomically creates the decision, source workflow event, and exact recipient-bound notification intent; no project inbox row exists before the worker consumes that intent.
- Consuming the intent creates one notice for the exact registered representative, records a materialized delivery attempt, and a repeat consumer call creates neither another attempt nor another notice.
- Invalid, stale, mismatched, rival, or revoked current authority is suppressed or failed without a notice; the delivery-attempt ledger records only a redacted code.
- Replaying the same decision does not create a duplicate notice.
- The representative can list an empty inbox and later the notice without `project.read`; a different bidder, guessed source/event, or revoked grant cannot read or retain access to it.
- English and Arabic Tender status pages render a safe notice and the link opens the correct qualification workspace.
- The API/OpenAPI/route response accepts only the new fixed notice code and UUID-scoped prequalification path.
