# Tender pre-qualification runtime — task brief

- **Task:** T-02 runtime continuation (BA-T04 / BA-T05)
- **Starting revision:** `eacc924` on `feature/dashboard-login-action-gates`; worktree is already dirty and must be preserved.
- **Dependencies already present:** Tender registration and immutable package configuration; controlled FileVersion metadata includes category, expiry and exact tender scope.
- **Shared contract:** `contracts/openapi/phases/tender.yaml` and `contracts/schemas/tender-contracts.schema.json`; BA-T04/BA-T05 accepted story pages in the delivery-plan Notion database.
- **Implementation ownership:** Tender module owns registration-scoped upload, submission attempts, evaluator decisions, state transitions, audits and outbox records. ControlledEvidence owns FileVersion/object storage. Web owns bidder/evaluator presentation; do not write evidence tables from Tender.
- **Authorization:** Current scoped grants, package/project/company and Tender roles; submission requires the registered contractor's `contractor-contracts-manager`; evaluation requires the Owner's `owner-technical-evaluator`. Deny cross-company and unqualified restricted-file access.
- **Required checks:** Test-first MySQL coverage for allowed and denied roles/scope, exact versions, format mismatch, expired evidence, deadline, idempotency/concurrency, immutable attempt history, resubmission limit, evaluator reason/score/evidence references and outbox atomicity; focused and full API, Pint, PHPStan, contract and web checks as applicable.
- **Open policy:** The approved source does not assign which evidence categories require a stated expiry. Reject an explicitly expired item; do not invent a missing-expiry rule. Record the remaining policy input and do not claim that criterion fully passes until it is resolved.
- **Delivery:** Local changes only; no commit, push, merge, deployment, live notification or real bid/payment. Keep T-02 in progress until owner review of the complete exact result.
