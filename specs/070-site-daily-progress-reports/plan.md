# Implementation plan

1. Add failing MySQL tests for daily-report creation, completeness, exact Contract/grant checks, and company isolation.
2. Add Site-owned MySQL tables and service/repository transitions for draft, issue, and correction revisions. Keep report versions and issued content immutable; write audit, idempotency receipt, and outbox transactionally.
3. Bind exact Contractor photo FileVersions through Controlled Evidence without accepting browser-supplied ownership or storage metadata.
4. Add scoped read projections for the reporting Contractor and authorized Owner/Consultant participants.
5. Connect typed Next.js BFF routes and a shared-component dashboard flow for draft, issue, correction, and history.
6. Run focused MySQL and web checks, then the relevant API, contract, and web CI gates. Preserve accepted evidence pins and report known unrelated failures separately.

## Dependency and guardrails

- Depends on the existing active-Contract, handover, scoped-grant, and Controlled Evidence read/upload boundaries.
- Any unavailable role or Contract source must fail closed; do not fabricate source rows in production code.
- No changes to Design, Contracts, Identity, Evidence, Payments, or Penalties owned tables.
- No commit, push, merge, deployment, external delivery, or real payment.
