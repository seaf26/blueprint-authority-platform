# T-03 / PL-16 Tender clarification response notices

## Brief

When the appointed Consultant Project Director records a versioned answer to a Contractor's clarification, notify only the current registered representative account that submitted the question. The notice opens the exact clarification card in the Tender documents workspace.

The fixed notice does not contain the question, response text, reason, file references, or any financial-envelope data. Email remains paused.

## Source and authorization

- The answer command already writes an immutable response, advances the clarification state, and records audit plus outbox event in one transaction. The notification uses that exact transition event and response ID/version.
- Only the original requester receives a notice, and only while that account remains the active registered Contractor representative for the same company and Tender.
- The resolver rechecks the exact response and disposition, clarification, project/Tender relationship, current representative, active Contractor account, published Tender, and current `tender.clarification.submit` grant as `contractor-estimator` whenever the notice is written or read.
- Revoked access, account or company changes, representative changes, source mismatch, or inaccessible Tender suppresses the notice from list/open/read. The notice does not grant access to the answer.
- The safe target is `/dashboard/tenders/{tenderId}/documents#clarification-{clarificationId}`. The existing Contractor clarification projection applies its current source and access rules.
- No email or external communication is sent.

## Acceptance

1. A successfully recorded answer creates one persistent notice for the exact current requester representative in the same transaction as the response and outbox event.
2. A command replay does not create another response or notice.
3. The source is pinned to the immutable answer response ID/version; only the current registered requester with current Contractor clarification authority can resolve it.
4. The link opens the exact clarification card and contains no authored content or document metadata.
5. English and Arabic UI use the existing notification inbox, stream, and read controls; the card anchor is stable for the loaded clarification.
6. No email, price, envelope, award, or payment information is exposed.

## Regression sources

Extend the synthetic clarification lifecycle case for same-event creation, replay deduplication, exact source/target, and revocation suppression. Extend strict notification decoder and panel source regressions for both accepted and malformed clarification anchors and bilingual copy. Do not run the tests in the coding batch; include them in final bulk verification.

## Dependencies and remaining gate

The requester account, current registration representative, exact-answer source, scoped role, and in-app inbox already exist. T-03, PL-16, and W-05 remain open until bulk verification, independent review, and owner review pass.
