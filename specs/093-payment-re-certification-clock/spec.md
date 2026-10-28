# RE certification and payment-clock origin

## Goal

Allow a currently appointed Consultant Resident Engineer, distinct from the Contractor submitter and Quantity Surveyor, to certify a QS-decided IPC claim. Persist the first successful certification time as the immutable payment-clock origin.

## Confirmed behavior and boundaries

- The action applies only to the exact active Contract, current completed three-party handover, submitted IPC version, and existing QS decision.
- A current Contract-scoped `payments.ipc.re-certify` grant and effective Consultant Execution appointment are required.
- Separation of duties is enforced: the RE account differs from both Contractor submitter and QS account.
- The first RE certification records an immutable server timestamp and transactional audit/outbox/idempotency records. An exact retry returns the original result and timestamp; it does not restart the clock or emit a second event.
- RE certification does not calculate a due date, amount, rate, payment position, Owner approval, bank evidence, or penalty deduction. Contract rates and payment periods remain unresolved.
- MySQL is authoritative. The API remains the authority; dashboard access uses the existing authenticated same-origin BFF, CSRF, and origin checks.
- No grants are issued to real accounts. Tests use synthetic identities only.

## Acceptance

1. An authorized independent RE can certify only a current QS-certified claim for the exact Contract.
2. Missing QS decision, stale version, wrong scope, revoked appointment/grant, and actor overlap fail without partial writes.
3. The persisted clock origin equals the first server certification time; exact retries preserve it and do not duplicate audit/outbox rows.
4. The queue and dashboard expose only the exact pending Contract-scoped claims and a certification action; no money or due date is displayed.
5. Focused MySQL, contract, BFF/dashboard, typecheck/build and static checks pass.

## Not in scope

Rates, payment-period durations, due-date calculation, Owner approval, bank verification, installments, Paid/Partially Paid status, penalties, final account, provider activation, or story/gate completion.
