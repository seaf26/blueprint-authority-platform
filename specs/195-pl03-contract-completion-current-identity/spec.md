# PL-03 Contract completion current login identity

## Scope

Contract completion and defects commands share `ContractCompletionWorkflow::execute`. The authenticated User-to-CustomerAccount mapping must be re-resolved inside the command transaction, before contract/source lookup or idempotency receipt replay. A missing or remapped identity must not reveal a historical completion result or append workflow state.

The command actions are configuration, practical completion certificate issue/countersign, defect report/correction, and closure decision. This spec does not change DLP terms, signature authority, defect policy, or completion/payment effects.

## Acceptance

1. The in-transaction identity check requires the same active account and company resolved before transaction entry.
2. Identity loss on a new command denies without a configuration/certificate/defect/decision record, command receipt, audit, or outbox event.
3. Identity loss on an exact retry denies without returning the prior result or changing the already-committed configuration, receipt, audit, or outbox history.
4. Existing current grant, Contract scope, role, source-version, and immutable-history behavior remains unchanged.

## Regression coverage and verification

`ContractSiteHandoverTest` contains deferred synthetic MySQL regressions for configuration denial on transaction-time identity loss and exact configuration-retry denial before historical result replay. These exercise the shared `ContractCompletionWorkflow::execute` guard. They have not been run; include them in the coordinated API/MySQL pass with the complete completion lifecycle and all command actions. PL-03 and M-06 remain open pending bulk verification and independent review.
