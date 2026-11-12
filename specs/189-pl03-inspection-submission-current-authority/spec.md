# Site inspection submission current-authority replay

## Task brief

- **Status:** implementation slice in progress; regression source is deferred to the coordinated bulk pass.
- **Task:** PL-03/E-02 — require current Contractor identity and scoped submission permission before replaying or creating an inspection submission.
- **Starting revision:** `5470a1d` on `feature/blueprint-completion`; preserve the dirty worktree.
- **Owned files:** `SubmitSiteInspection`, `ExecutionAppointmentLookupTest`, this spec, and the full-completion plan.
- **Authority:** current authenticated User-to-CustomerAccount mapping, active awarded Contractor company, active Site Contract, current `site.ir.submit` grant for the exact Contract and discipline, and current submission source pins.
- **Next dependency:** include the regression in the Site/API/MySQL bulk suite and the PL-03 fresh independent review.

## Problem

Inspection submission looked up a matching command receipt before checking that the actor's company was still the awarded Contractor and still held the discipline-scoped submit grant. The account object was also resolved before the transaction and reused inside it. A matching retry could therefore return a receipt after the user-to-account mapping or current permission changed.

## Acceptance criteria

1. Re-resolve the authenticated User's account mapping inside the transaction and require it to match the preflight account and company.
2. Lock the Contract, require current Site availability, awarded-company match, and current discipline-scoped submit authority before reading the idempotent receipt.
3. Preserve the existing receipt fingerprint and historical result semantics for an authorized retry.
4. When a synthetic identity mapping disappears after a successful submission, deny the retry and leave the single original inspection, command, audit, and outbox record unchanged.
5. Keep all existing exact handover, work-item, drawing, RFI/NCR, and evidence checks for new submissions; do not add another record or change notification behavior.

## Scope limits

No role or permission is added. No inspection SLA, qualification grade, quantity, or payment eligibility rule changes. This corrects transaction-time identity and current-policy enforcement only.
