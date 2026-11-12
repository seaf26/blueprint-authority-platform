# Owner IPC Line Assessment Preview

## Purpose

Show the Owner the Quantity Surveyor's exact per-line assessment while reviewing an RE-certified IPC. The existing queue already presents total certified quantity and accepted Site quantities, but it does not show which quantity was certified for each claim line, any independently measured quantity captured by the QS, or the QS's recorded reduction reason.

## Authority and source of truth

- Existing endpoint: `GET /api/v1/contracts/{contractId}/payment-ipc-claims/owner-queue`.
- Existing policy: current contract-scoped `ipc.owner-approve` grant for Owner CEO or Owner Finance, with existing Contract activation, handover, scope, and duty-separation checks.
- Authoritative source: immutable `payment_ipc_claim_qs_line_decisions`, selected only when `decision_id` matches the current claim's exact QS decision, `claim_line_id` matches the exact IPC line, and `target_business_version` matches the current claim version.
- Parent decision source: `payment_ipc_claim_qs_decisions`, already required by the Owner queue and linked to the exact RE recertification.
- No new authority, source table, write, migration, or financial state is introduced.

## Projection

Each Owner queue line returns `qsLineDecision` as either:

```json
{
  "certifiedQuantity": "8.000000000",
  "measuredQuantity": "8.500000000",
  "reductionReason": "Measured quantity is lower than claimed."
}
```

or `null` when the immutable current QS decision has no exact line decision, as can occur in legacy records. The API must not infer a line allocation from the aggregate QS certified quantity. This projection contains quantities and a reason only; it does not contain a rate, currency, amount, payment term, deduction, or transfer detail.

## UI behavior

- The Owner queue shows the exact per-line QS certified quantity, measured quantity when present, and reduction reason when present. All displayed submitted, accepted, remaining claimable, QS-certified, and measured quantities use the active project/account locale for numeric digits and decimal separator while preserving the source decimal precision; English keeps the existing canonical decimal string.
- A null line decision receives explicit English and Arabic copy explaining that this historical record has no stored line-level QS assessment.
- User-entered reduction text uses automatic text direction. Quantities and units remain isolated left-to-right; units and identifiers retain their existing text.
- Existing Owner instruction and dispute actions, idempotency, CSRF, and payment-unavailable states are unchanged.

## Acceptance and regression sources

1. A current Owner can read a line assessment only from the exact current QS decision and IPC line.
2. A legacy decision without a line row returns `qsLineDecision: null` and remains readable.
3. The Owner queue denies an out-of-scope role and retains existing Company/Project/Contract scope checks.
4. The strict web adapter accepts either the closed assessment object or null, and rejects malformed quantities, empty/oversized reason values, extra properties, and financial fields. The reason length matches the existing QS command contract.
5. The English and Arabic Owner UI labels the certified quantity, optional measured quantity, reason, and legacy-null state.
6. The projection adds no write, changes no payment state, and exposes no financial or bank data.

Synthetic API data is created by `CertifyIpcQuantityTest::seedSubmittedClaim()` and the QS/RE certification helpers. Web shape sources live in `apps/web/scripts/payment-owner-queue.test.mjs`. Bulk checks and browser walkthrough remain deferred to the project verification pass.

## Explicitly out of scope

Gross/net IPC preview; BOQ rates; variation, advance, retention, penalty, or other deductions; payment due date; financial opening or transfer; changes to QS/RE/Owner decisions; and any interpretation of legacy aggregate quantity.
