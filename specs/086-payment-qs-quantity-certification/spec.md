# QS quantity certification

## Brief

- **Task:** PAY-IPC-03A — implement the QS decision on a submitted quantity-only IPC.
- **Starting revision:** `eacc924` on `feature/dashboard-login-action-gates`; substantial local changes are already present and must be preserved.
- **Owned files:** Payments API services/repositories/controllers/provider/routes/migration/feature tests; Payments OpenAPI schema and contract tests; this spec folder.
- **Dependencies:** submitted Contractor quantity claims and the one-current-work-item/unit boundary from specs 084–085.
- **Authoritative contracts:** `specs/009-payments-closeout-contracts/spec.md`, `contracts/openapi/phases/payments-closeout.yaml`, the accepted access-delegation vocabulary containing `execution-quantity-surveyor`, current Contract/Execution appointment contracts, and the transactional event envelope.
- **Checks:** isolated MySQL tests for exact QS authorization, consultant appointment, separation of duties, same Contract/item/unit, exact target version, quantity ceiling, reduction reason, immutable decision, idempotency, audit/outbox atomicity, contract/API parity, PHPStan, Pint, OpenAPI lint, and `git diff --check`.
- **Next dependency:** PAY-IPC-03B adds the QS queue and certification form to the authenticated dashboard. Commercial rates/periods are not dependencies for certifying quantity.

## QS decision rule

The currently granted `execution-quantity-surveyor` for the exact Contract and an effective Consultant Execution appointment may certify a submitted IPC's total quantity or reduce it. The Contract must be active and have a current completed three-party handover; a site-availability flag alone is insufficient. The server derives the submitted quantity from its immutable single-work-item claim lines; QS quantity cannot exceed that amount. A reduction requires a written reason, and an explicit JSON `null` is invalid. A different account and user from the Contractor submitter must perform the QS action. The decision is append-only and commits with its command receipt, audit row, and workflow outbox event. It creates no money, due date, Owner approval, or paid status.

The maximum supported QS certification is also bounded by the exact accepted Site quantity remaining after other submitted claims against that same accepted-quantity ID and business version. The queue presents this ceiling and flags any already-submitted excess for review. The server recalculates the ceiling while holding the Contract/claim decision transaction and rejects a certification above it. One accepted-quantity source may appear only once in a submitted claim/draft line set, preventing duplicate source reuse.

Decimal quantities use a string wire representation at nine fractional digits so MySQL `DECIMAL(30,9)` values never pass through binary floating-point conversion. This is a precision-preserving API representation change; the task remains for end review.
