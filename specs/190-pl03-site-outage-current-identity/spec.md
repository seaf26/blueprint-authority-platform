# Verified Site outage current identity

## Task brief

- **Status:** implementation slice in progress; regression source is deferred to the coordinated bulk pass.
- **Task:** PL-03 — revalidate current Owner identity inside the transaction before outage-verification receipt lookup.
- **Starting revision:** `5470a1d` on `feature/blueprint-completion`; preserve the dirty worktree.
- **Owned files:** `VerifySiteSystemOutage`, `ExecutionAppointmentLookupTest`, this spec, and the full-completion plan.
- **Authority:** active Owner account mapping, active Owner company, current Contract-scoped `site.outage.verify` grant, and exact controlled outage-evidence FileVersion.
- **Next dependency:** include the regression in the Site/API/MySQL bulk pass and PL-03 independent review.

## Problem and behavior

The service checked the Owner role and Contract scope inside its transaction but used an account resolved before the transaction. A current matching retry could continue on a stale login-to-account mapping.

The service now resolves the User's current account inside the transaction, requires the account and company to match preflight, then continues through the existing Contract, current-grant, receipt, and exact-evidence checks.

## Acceptance criteria

1. A valid synthetic Owner action records one immutable outage, command, audit, and outbox event.
2. If the Owner account mapping disappears on a matching retry, the request is denied before receipt replay.
3. Denial leaves the original four records unchanged and creates no duplicate side effect.
4. Existing outage interval, evidence scope, grant, and SLA-adjustment semantics remain unchanged.

## Deferred verification and limits

`ExecutionAppointmentLookupTest` adds a committed-command retry with a synthetic identity repository that removes the mapping on the transactional lookup. Run it with the bulk Site/API/MySQL checks. No outage rule, SLA, permission, or external effect is changed.
