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

## F-02 slice checkpoint

Source review confirms the current implementation covers the F-02 decision
criteria:

- A QS line decision below that line's submitted quantity requires a nonblank
  written reduction reason. The aggregate-only request shape is accepted only
  when line allocation is unambiguous; a reduced multi-line claim requires
  explicit per-line decisions and matching totals.
- RE certification reads the current immutable QS decision for the exact
  submitted IPC business version, records that decision ID, and rejects stale
  claim/QS versions. The current scoped RE permission, effective Execution
  appointment, and separate Contractor/QS/RE actors are checked at command
  time.
- The first committed server timestamp is persisted as `clock_started_at` in
  the immutable RE certification and returned as `clockStartedAt`. An exact
  retry returns the original timestamp and does not create another event.
- A payment period/calendar is not configured. Therefore no due date is
  produced; due-date calculation remains unavailable until a contract-backed
  setting exists. Approval remains separate from payment and transfer states.

Regression source for these paths is present in the existing Payments feature
coverage. Execution is intentionally deferred to the coordinated verification
pass; this checkpoint does not mark F-02 complete or verified.

## Acceptance

1. An authorized independent RE can certify only a current QS-certified claim for the exact Contract.
2. Missing QS decision, stale version, wrong scope, revoked appointment/grant, and actor overlap fail without partial writes.
3. The persisted clock origin equals the first server certification time; exact retries preserve it and do not duplicate audit/outbox rows.
4. The queue and dashboard expose only the exact pending Contract-scoped claims and a certification action; no money or due date is displayed.
5. Focused MySQL, contract, BFF/dashboard, typecheck/build and static checks pass.

## Not in scope

Rates, payment-period durations, due-date calculation, Owner approval, bank verification, installments, Paid/Partially Paid status, penalties, final account, provider activation, or story/gate completion.
