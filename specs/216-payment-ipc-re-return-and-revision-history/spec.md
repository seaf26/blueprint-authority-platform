# IPC RE return and corrected revision history

## Goal

Let an authorized Resident Engineer return an exact QS-certified IPC to the Quantity Surveyor with written comments. Let the Contractor submit one corrected immutable IPC version linked to that returned version. Route the corrected version through QS and RE review again while preserving the earlier decisions and a readable history.

## Actor and record rules

- The Resident Engineer must have the current Contract-scoped `payments.ipc.re-certify` grant and current Consultant Execution appointment. The RE must differ from the Contractor submitter and the QS actor.
- The command pins the IPC business/concurrency version and the exact QS decision. It stores actor account/company/role, comments, server timestamp, idempotency result, audit, and outbox event transactionally.
- A claim version can have only one RE outcome: certification or return. A return is immutable and does not start a payment clock or create payment/amount state.
- A Contractor may submit one correction for a returned version, only for the same active Contract and Contractor company, and only while the return references the exact current claim version. The corrected claim is a new record linked by `revision_of_claim_id`; its business version increments from its parent. The original claim, QS decision, and RE return remain immutable.
- The corrected claim is independently reviewed by QS and RE. The QS queue exposes the parent claim reference, return comments, and return timestamp. The Contractor history shows the returned stage and comments, the parent link on the corrected version, and which child superseded the parent. An eligible returned claim offers a “prepare corrected claim” action that selects the exact parent version for the Contractor submission form.
- Evaluator/Owner projections expose no additional financial-envelope data. This workflow creates no amount, due date, payment status, transfer, or external message.

## Interface

- `POST /api/v1/contracts/{contractId}/payment-ipc-claims/{claimId}/commands:return-to-qs`
- Contractor claim submission accepts the paired `revisesClaimId` and `expectedRevisionBusinessVersion` fields for one correction, with or without the existing exact server-draft reference.
- QS pending claims include nullable `revisionContext` with parent claim ID/version and RE comments/time.
- Contractor history includes nullable `reReturn` and `revisionOf` references; stage includes `returned-to-qs`.

## Acceptance evidence to collect in the bulk verification pass

1. RE returns the exact current QS-certified version with comments; stored actor, decision link, timestamp, immutable receipt, audit, and outbox match.
2. Identical retry replays one result. Changed payload under the same key conflicts. A second return or RE certification for that version conflicts.
3. Contractor from the awarded company submits one linked corrected version. Cross-company, stale-version, wrong-Contract, missing-return, and duplicate-correction attempts fail closed.
4. QS queue shows exact parent context and recertifies the child. RE queue then shows that child and permits the next exact RE decision.
5. Contractor history retains the returned parent decision/comments and links the child to the parent. Earlier records remain unchanged.
6. A corrected version can itself be returned and corrected once, producing a second immutable link in the history chain; the original and intermediate versions remain visible and unchanged.
7. No return or correction response contains payment amount/state or causes a transfer/clock effect. English and Arabic UI render status, comments, links, and dates correctly.
