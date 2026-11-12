# Contractor IPC line decision history

## Scope

Expose the Contractor's own immutable QS decision details by submitted claim line. This is a read-only extension of the existing awarded-company claim-history projection. It does not introduce monetary values, payment status, bank data, or new workflow commands.

## Source and authorization

- The existing Contractor history read remains limited to the awarded Contractor company, exact Project and Contract, current `contract.read` authority, and submitted claim records.
- Per-line decisions are joined to the exact claim, claim line, immutable QS decision, and target claim business version. The joined claim must match the same Contract, Project, and Contractor company.
- The projection returns the exact claim-line ID, unit, claimed quantity, certified quantity, optional measured quantity, and optional reduction reason. It does not infer a split from the aggregate QS decision.
- A claim without immutable line-level QS decisions returns an empty line-decision list. Existing aggregate history remains visible.

## UI behavior

- English and Arabic Contractor claim history displays each returned line's submitted, certified, and optional measured quantity with its unit.
- A reduction reason is displayed as user content with automatic text direction.
- The screen continues to show only quantity review stages and immutable references. No payment amount, due date, payment state, transfer, or bank evidence is added.

## Regression coverage

- API service regression returns the exact line quantities and reason for the awarded company's claim history and preserves the no-payment-fields boundary.
- Web parser rejects duplicate/invalid line references, malformed decimal quantities, over-certification, and a reduction with no reason.
- OpenAPI describes the bounded line list and nullable measured quantity/reason; the EN/AR panel renders the immutable fields.
- Checks are deferred to the coordinated Payments/MySQL, contract, web, and bilingual browser batch. This implementation checkpoint does not close F-01/F-02/F-03 or any Web task.
