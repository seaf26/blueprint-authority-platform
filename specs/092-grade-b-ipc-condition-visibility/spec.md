# Grade B IPC review-condition visibility

## Task brief

- **Task:** E-05 / local 092 — retain the existing immutable Grade B condition through authorized IPC review queues.
- **Base revision:** `ad321e4217541c4f0f15339672fb5470d1018fa1`.
- **Branch:** `feature/grade-b-condition-warnings`.
- **Owned files:** Payments API queue repositories/services/tests; Payments OpenAPI schemas and contract tests; authenticated Payments BFF parsing/types/routes; existing QS/RE queue presentation and tests; this spec and its verification record.
- **Required authority:** BA-E05 AC3, [Notion story](https://app.notion.com/p/400364308dec81d8bf76f4cce19fb97d); `specs/084-payment-claim-runtime`; `specs/086-payment-qs-quantity-certification`; `specs/088-payment-qs-certification-dashboard`; `specs/093-payment-re-certification-clock`; `contracts/openapi/phases/payments-closeout.yaml`.
- **Dependencies:** the Payments-owned immutable `payment_ipc_claim_lines.condition_snapshot` already written from a current Grade B Site source. No Site table is changed or written by this task.

## Accepted behavior

An authorized QS or Resident Engineer reviewing a pending, exact Contract IPC sees every open Grade B condition and a visible warning alongside the existing work item, unit, and quantity. The condition is a read-only snapshot from the existing claim line. Its presence does not prevent QS or RE certification. The existing submission result and outbox event remain the warning log; the current QS/RE decision result and event contracts have no condition fields, so this slice leaves them unchanged rather than inventing additional audit semantics. Authorized queue projections do not expose evidence storage locators or Contractor identity beyond existing policy.

## Exclusions and unresolved dependencies

- Do not change Grade B condition lifecycle, create correction/closure records, choose a closure authority, or change Site data.
- Do not add notifications, money, rates, payment status, ledger behavior, eligibility rules, or additional audit semantics.
- Do not expose object storage metadata, actor identity, or unscoped claim records.

## Planned verification

1. RED-first isolated DBngin MySQL coverage for Grade B conditions in QS and RE queue/review paths, including continued certification eligibility.
2. Focused Payments feature tests and relevant API suite on an isolated MySQL schema; no SQLite or Docker.
3. Payments OpenAPI/phase validation; BFF/dashboard route and data tests; Next typecheck, build and targeted Biome lint.
4. PHP Pint, Payments PHPStan, and `git diff --check`.

## Next dependency

BA-E05 AC4 remains blocked on an owner decision defining Grade B correction-evidence submitter, responsible reviewer, closure authority, and whether a new inspection is required. Notification delivery remains separately unselected.
