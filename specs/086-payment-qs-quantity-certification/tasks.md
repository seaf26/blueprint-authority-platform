# Tasks

- [x] PAY-IPC-03A — test-first QS API command, scoped Consultant authority, immutable decision/receipt, audit/outbox, and exact quantity bounds (local implementation and independent verification; owner acceptance open).
- [x] Verify exact retries replay; conflicting/stale retries and separation-of-duties violations write nothing, including incomplete three-party handover.
- [x] Validate the decimal-string request shape against the Payments contract and focused API/contract checks.
- [ ] Keep QS dashboard form (PAY-IPC-03B), rates, periods, monetary calculations, later approvals, and story/gate acceptance open.

### PAY-IPC-03A local implementation checkpoint (2026-10-27; not owner-accepted)

- **Starting revision/environment:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on the already-dirty `feature/dashboard-login-action-gates` worktree. Existing modified and untracked work was preserved; the isolated test schema was `blueprint_authority_payments_work_20261027` only.
- **Implemented API boundary:** `POST /api/v1/contracts/{contractId}/payment-ipc-claims/{claimId}/commands:qs-certify` accepts only `expectedBusinessVersion`, `expectedConcurrencyVersion`, canonical `qsQuantity` decimal string, and optional `reductionReason`, with an `Idempotency-Key`. It locks the exact submitted Payments claim and checks active/available Contract, exact Contract/project/version, current `execution-quantity-surveyor` grant scoped to that Contract, active Consultant Execution appointment, and a QS account distinct from the Contractor submitter. The identity model's one-user/one-customer-account invariant makes that account separation also user separation.
- **Persistence and effects:** Payments records one immutable QS decision, command receipt, audit row, and transactional workflow outbox event in one MySQL transaction. Exact current-authority retry replays the stored result; changed retries, stale target/concurrency, a second decision, missing authority/appointment, over-certification, and unexplained reductions persist nothing. Quantity is derived with MySQL `DECIMAL(30,9)` aggregation across immutable claim lines. The command exposes and stores no rate, amount, due date, Owner approval, paid state, or provider behavior.
- **Contract parity:** Payments OpenAPI documents the command and a shared canonical non-negative `DECIMAL(30,9)` string shape. Existing public IPC submission/QS command schemas and examples use that same string shape; the fixture retains numeric values only for internal contract-rule arithmetic before public-command projection.
- **Still open:** PAY-IPC-03B dashboard work, monetary/rate/period logic, RE certification, Owner approval, payment/receipt/provider behavior, story/gate acceptance, and Seaf's end review. No commit, push, merge, deployment, or provider action occurred.

### Independent verification additions (2026-10-27)

- Fresh verification found that `site_activation = Available` alone did not prove the required completed handover. QS authorization now also requires the Contracts-owned current completed three-party handover; a missing current handover returns a denial and creates no QS records. The valid fixture models all three handover parties.
- The validator rejects explicit `reductionReason: null`; omission is accepted only when the QS quantity equals the submitted quantity, while a reduced quantity requires a nonempty reason.
- Isolated MySQL `CertifyIpcQuantityTest.php`: **4 tests / 78 assertions passed**.
- Isolated MySQL `SubmitIpcClaimTest.php`: **4 tests / 67 assertions passed**.
- Payments contract tests: **24 passed**; Redocly valid; Pint passed; PHPStan 0 errors; `git diff --check` passed.
- The independent review fixes were in-scope and retested. PAY-IPC-03B and all later payment stages remain open; story/gate acceptance remains open for Seaf's final review.
