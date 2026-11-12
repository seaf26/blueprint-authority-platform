# Resident Engineer IPC Line Assessment Preview

## Purpose

Give the appointed Resident Engineer the exact Quantity Surveyor decision for each claim line before the RE certifies or returns the IPC. The current RE queue shows aggregate certified quantity and accepted Site sources, but omits the immutable per-line QS certified quantity, independently measured quantity, and reduction reason.

## Authority and source of truth

- Existing endpoint: `GET /api/v1/contracts/{contractId}/payment-ipc-claims/re-queue`.
- Existing authorization remains the current Contract-scoped `payments.ipc.re-certify` permission plus the appointed execution RE, current Contract/handover, scope, and duty-separation checks.
- Each line decision is selected from `payment_ipc_claim_qs_line_decisions` only when `decision_id` matches the exact QS decision for the claim, `claim_line_id` matches the exact IPC line, and `target_business_version` matches the current claim.
- A missing immutable line row is returned as null. The API must not infer a line quantity or reduction reason from the aggregate QS decision.
- No new authority, write, table, migration, financial state, or payment formula is introduced.

## Projection and presentation

The line shape reuses the shared `IpcQsLineDecision` contract:

```json
{
  "certifiedQuantity": "8.500000000",
  "measuredQuantity": "8.750000000",
  "reductionReason": "Measurement supports a lower certified quantity."
}
```

The EN/AR RE queue displays certified quantity, measured quantity when present, and the reason when present. Legacy records show explicit absence copy. Authored text uses automatic direction; quantities and units remain isolated. RE certification, return-to-QS, deadlines, and payment actions remain unchanged.

## Acceptance and regression sources

1. The API returns the line data from the exact current QS decision and IPC line only.
2. Legacy decisions without an immutable line row return `qsLineDecision: null` and remain reviewable.
3. Existing RE appointment, grant, Contract, handover, duty-separation, and no-actor-ID protections remain unchanged.
4. The strict BFF projection accepts the closed line decision or null and rejects malformed quantities, empty/oversized reasons, and extra properties inside the decision.
5. English and Arabic UI present the fields and legacy-null state without exposing money, rates, payment terms, or bank data.
6. Existing RE certify and return actions retain exact versions and idempotency behavior.

Synthetic API records use `CertifyIpcQuantityTest::seedSubmittedClaim()` and `test_re_queue_is_exact_pending_only_and_omits_actor_ids()`. Web regression sources live in `apps/web/scripts/payment-re-certification.test.mjs`. Execution, MySQL authorization checks, and bilingual browser acceptance remain deferred to the coordinated verification pass.

## Explicitly out of scope

BOQ rate, amount, gross/net preview, advance/retention/VO/penalty deductions, payment due date, money transfer, change to QS decision, or any reinterpretation of legacy aggregate quantity.
