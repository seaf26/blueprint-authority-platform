# F-04 payment-status history

## Scope

The read-only history returns immutable Owner instructions pinned to their exact IPC, QS, and RE source versions. For each instruction, it derives `Unpaid`, `PartiallyPaid`, or `Paid` only from the exact Owner-approved payable and manually verified installments linked to that same instruction, IPC business version, and currency. If a payable is missing, the projection remains `Unpaid` and `Unavailable`; inconsistent or impossible settlement sources return `Unavailable` without suggesting a balance.

The history exposes status only. It omits payable and installment amounts, currency, transfer references, evidence IDs or bytes, due dates, bank details, provider data, and penalty fields. Contract and project scoping remain on every query. Historical instructions remain available with their exact historical IPC lineage even after a later Contract business version.

The bilingual dashboard labels each payment status in English and Arabic. The existing exact IPC position remains the place for separately authorized amount/evidence views; receipt confirmation remains a distinct Contractor action and does not change payment status.

## Exclusions

This read creates no money amount, formula, deduction, due date, transfer, provider call, bank verification, payment event, status transition, audit event, outbox message, migration, or write. It trusts only immutable payable and Finance-verified installment facts already recorded by the F-03 workflow; it does not assert that a real-world bank transfer occurred.

## Acceptance evidence

- An exact payable with no installment projects `Unpaid` and `Available`.
- One verified installment below the payable projects `PartiallyPaid`; installments exactly equal to the payable project `Paid`.
- Missing payable remains `Unpaid` and `Unavailable`.
- Wrong instruction, IPC business version, or currency does not contribute to settlement; inconsistent rows fail closed as `Unavailable`.
- The response contains no amount, currency, transfer reference, evidence reference, or due date and the read creates no audit/outbox events.
- OpenAPI, BFF parsing/types, and EN/AR status labels accept the same status values.

## Verification state

API and web regression sources were added or updated for unpaid/unavailable, unpaid/available, partial, paid, inconsistent, no-value-disclosure, no-write, and bilingual presentation behavior. Tests and validators remain deferred to the coordinated Payments/API/contract/Web bulk pass; F-04 remains open until that verification and owner review.
