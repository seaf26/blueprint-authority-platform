# Payment claim single-work-item boundary

## Brief

- **Task:** PAY-IPC-02A — constrain each Contractor IPC quantity claim to one current signed Contract work item and unit.
- **Starting revision:** `eacc924` on `feature/dashboard-login-action-gates`; the worktree already contains extensive local implementation and untracked files. Preserve all existing work.
- **Owned files:** Payments API service/repository/controller and focused tests; Payments OpenAPI option/creation schemas and validator; Next.js payment claim BFF adapter, routes, and dashboard component; this spec folder.
- **Requirements:** accepted Payments API contract (`contracts/openapi/phases/payments-closeout.yaml`), especially `IpcSubmissionCommandSchema`'s singular `workItemRef` and `unit`; current Site and Contract source ownership; approved MySQL/idempotency/audit/outbox rules.
- **Checks:** MySQL feature regression rejecting mixed work items without writes; same-item multi-source submission remains valid; Web adapter tests, typecheck/build, contract tests/lint, Pint, PHPStan, and `git diff --check`.
- **Next dependency:** QS quantity certification against one work item/unit. Rates and payment periods remain unresolved and are excluded.

## Rule

An IPC claim may contain several exact Site accepted-quantity sources only when every source resolves to the same current signed Contract work item and unit. A claim mixing distinct work items or units is rejected before any claim, command receipt, audit, or outbox write. This preserves the approved single `workItemRef` and `unit` model for the later QS quantity decision.
