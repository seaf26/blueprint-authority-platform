# Tender Prequalification Decision Notices

## Purpose

Notify the registered Contractor representative when the Owner records a prequalification decision, so they can return to the Tender qualification workspace and review their current status.

## Behavior

- Create a durable in-app notice in the same transaction as the committed decision and outbox event.
- Address only the account recorded as the current registration representative for that bidder company and Tender.
- Resolve the notice only while the published Tender, registered bidder, active representative account, and current `tender.prequalification.submit` grant remain valid.
- Bind the notice to the exact decision ID, Tender business version, and committed workflow event. A stale, mismatched, or revoked source must disappear from list, stream, open, and read operations.
- Show fixed English and Arabic copy and link to that Tender's prequalification workspace. Never include the decision reason, evidence, scores, competitor data, or financial information in the notification projection.
- Permit a current registered representative with a `tender.prequalification.submit` grant to list an empty or populated inbox without general `project.read`, so an already-open status page can receive the notice. Revalidate every notice with its own source resolver; this does not grant project access.
- Deduplicate retries using the existing notification event/recipient key.

## Acceptance evidence to collect in bulk verification

- A synthetic Owner decision creates one notice for the exact registered representative and the corresponding committed outbox event.
- Replaying the same decision does not create a duplicate notice.
- The representative can list an empty inbox and later the notice without `project.read`; a different bidder, guessed source/event, or revoked grant cannot read or retain access to it.
- English and Arabic Tender status pages render a safe notice and the link opens the correct qualification workspace.
- The API/OpenAPI/route response accepts only the new fixed notice code and UUID-scoped prequalification path.
