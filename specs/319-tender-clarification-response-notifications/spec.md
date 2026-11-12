# T-03 / PL-16 Tender clarification response notices

## Brief

When the appointed Consultant Project Director records a versioned `answered` or `out_of_scope` response to a Contractor's clarification, notify only the current registered representative account that submitted the question. A `scope_change_pending` response stays private to the authorized Project Director and Owner addendum workflow: the bidder sees neither its text nor an answer notice until the Owner issues the exact numbered addendum. The addendum notice then directs registered bidders to the published documents.

The fixed notice does not contain the question, response text, reason, file references, or any financial-envelope data. Email remains paused.

## Source and authorization

- The answer command already writes an immutable response, advances the clarification state, and records audit plus outbox event in one transaction. The notification uses that exact transition event and response ID/version.
- `scope_change_pending` content is suppressed from requester detail and list projections unless a published addendum binds the exact clarification ID, response ID, and response version. The answer notice resolver accepts only `answered` and `out_of_scope`; addendum issuance has its own shared-recipient notice.
- Only the original requester receives a notice, and only while that account remains the active registered Contractor representative for the same company and Tender.
- Contractor requester detail reads recheck current login identity, active Contractor account/company, registered representative, published Tender/project relationship, and the exact current `tender.clarification.submit` scope before returning question or response content. The Project Director's existing scoped read path remains available.
- The resolver rechecks the exact response and disposition, clarification, project/Tender relationship, current representative, active Contractor account, published Tender, and current `tender.clarification.submit` grant as `contractor-estimator` whenever the notice is written or read.
- Revoked access, account or company changes, representative changes, source mismatch, or inaccessible Tender suppresses the notice from list/open/read. The notice does not grant access to the answer.
- The safe target is `/dashboard/tenders/{tenderId}/documents#clarification-{clarificationId}`. The existing Contractor clarification projection applies its current source and access rules.
- No email or external communication is sent.

## Acceptance

1. A successfully recorded `answered` or `out_of_scope` response creates one persistent notice for the exact current requester representative in the same transaction as the response and outbox event. `scope_change_pending` creates no requester notice.
2. A command replay does not create another response or notice.
3. The source is pinned to the immutable answer response ID/version; only the current registered requester with current Contractor clarification authority can resolve it.
4. The link opens the exact clarification card and contains no authored content or document metadata.
5. English and Arabic UI use the existing notification inbox, stream, and read controls; the card anchor is stable for the loaded clarification.
6. No email, price, envelope, award, or payment information is exposed.
7. Before Owner issuance, requester list/detail projections omit pending shared-scope response text and reason. After issuance, only the exact response bound by the numbered addendum becomes visible in the requester thread.
8. A Contractor requester whose exact Tender grant is revoked cannot read clarification detail or its response, even when the same account originally submitted the question.

## Regression sources

Extend the synthetic clarification lifecycle case for same-event creation, replay deduplication, exact source/target, and revocation suppression. Extend strict notification decoder and panel source regressions for both accepted and malformed clarification anchors and bilingual copy. Do not run the tests in the coding batch; include them in final bulk verification.

## Dependencies and remaining gate

The requester account, current registration representative, exact-answer source, scoped role, and in-app inbox already exist. T-03, PL-16, and W-05 remain open until bulk verification, independent review, and owner review pass.
