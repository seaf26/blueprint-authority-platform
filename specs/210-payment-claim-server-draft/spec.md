# F-01 — Resumable Contractor quantity draft

## Goal

Close the known unsent-claim loss gap by storing Contractor IPC quantity drafts in the Payments module. A draft is a private, resumable work-in-progress record; it is not a submitted claim and does not reserve accepted Site quantity.

## Authority and scope

- Extend the quantity-only claim flow in [spec 084](../084-payment-claim-runtime/spec.md) and current `SubmitIpcClaim` authorization/source rules.
- Reuse current Contract, Site accepted-quantity, and Payments module ownership boundaries.
- Keep each draft to one Contract work item and unit, matching submitted IPC constraints.
- Keep one current draft per Contractor account, Contract, and work item. Saving creates an immutable numbered draft revision; reads return only the current Contractor's records.

## Required behavior

1. Save and read drafts through authenticated, Contract-scoped API/BFF routes. Re-resolve the current User-to-account mapping and `payments.ipc.submit` grant for every operation.
2. Validate every line against the exact accepted-quantity ID and business version, exact active Contract version, Grade A/B source, current Contract work item and unit, and the normal quantity ceiling. A changed/missing source returns a conflict and does not replace the last saved revision.
3. Require an expected draft version when replacing an existing draft. Reject stale concurrent writes; retries with the same command ID and identical payload replay only after the command receipt is bound to its immutable draft-version row, exact lines, actor, Contractor/Project/Contract/work-item scope, and Contract version. A successful replay does not re-run the remaining-quantity ceiling after a later claim has consumed the same quantity; it does not create a second draft revision or audit. Changed command reuse conflicts.
4. Persist only draft identity/scope, exact source references, claimed quantities, immutable revision/version, actor and timestamps, command receipt, and audit. Do not write workflow outbox events for an unsent draft.
5. Draft quantities do not reserve Site quantity, enter QS/RE/Owner queues, create an IPC claim, or change a payment/contract state. Existing submission remains the only operation that creates a claim and reservation.
6. Discard is an explicit append-only draft revision/status transition; it does not delete history. A discarded work-item draft can be saved again as a new active version under the same Contractor/Contract/work-item identity.
7. Contractor UI loads the current drafts, restores them by work item, explicitly saves edits, reports stale-source/concurrent-edit conflicts in EN/AR, and retains the before-unload warning until server confirmation. Submission carries the exact active draft ID and version; the API verifies its immutable lines match the submitted quantities and atomically marks that draft submitted with the created IPC claim.
8. No password, financial amount/rate, bank evidence, payment status, certification, or penalty data is stored or returned.

## Interfaces to add

- `GET /api/v1/contracts/{contractId}/payment-ipc-claim-drafts`
- `PUT /api/v1/contracts/{contractId}/payment-ipc-claim-drafts/{workItemId}` for versioned save
- `POST /api/v1/contracts/{contractId}/payment-ipc-claim-drafts/{workItemId}/commands:discard`
- Matching authenticated same-origin BFF routes, OpenAPI, route inventory, and strict response/request parsing.

The contract must use closed request/response shapes and safe concealed access errors. No public read of another account's draft is permitted.

## Regression sources to add

- API/MySQL: authorized save/read/replay; exact saved-version receipt binding; replay after linked claim submission; exact discard replay/history; changed payload reuse; stale expected-version conflict; missing/expired authority; foreign company/Contract; Grade C/D and stale Site source; over-quantity; mixed work item/unit; no submitted claim, quantity reservation, outbox, amount, or payment mutation from saving/discarding.
- Web: restore per-work-item values, save confirmation before clearing unload warning, conflict and unavailable states, same-origin/CSRF, EN/AR RTL, and no amount/payment fields.
- Contract: OpenAPI/route inventory and strict parser parity.

## Verification boundary

Add regression sources with implementation, but defer all test/build/lint/typecheck/validator/database/browser execution to the coordinated bulk pass. Keep F-01 and W-05 open until those checks and the authenticated bilingual walkthrough pass.

## Implementation checkpoint — 2026-11-10

Implemented in source: Payments-owned draft/version/command/audit tables and repository; scoped list/save/discard services and API routes; same-origin authenticated BFF endpoints with strict parsing; EN/AR restore/save/discard UI; exact draft ID/version linkage on submission with server-side snapshot comparison and transactional submitted transition; OpenAPI and deferred web regression source updates. Regression sources are not run. Independent review and bulk verification remain outstanding; F-01/W-05 stay open.

## Receipt replay hardening — 2026-11-10

Save/discard retries now validate the command result against the exact immutable draft version and current Contract/Project/company/account/work-item authority. Save replay resolves before rechecking quantity consumption so a later successful claim cannot turn an exact retry into an over-quantity error. Feature regression sources cover repeated save, replay after submission, and repeated discard with single history writes. No checks were run; keep F-01/PL-03 open pending the coordinated bulk pass and independent review.
