# PL-03 Site command current login identity

## Scope

Site commands that resolve an account before opening a transaction must re-resolve the authenticated User's current account mapping after the transaction starts. They must stop before source lookup, idempotency receipt replay, or writes when the mapping is missing or now resolves to a different account/company.

## Covered commands

- Submit an RFI (`site.rfi.submit`).
- Raise a manual NCR (`site.ncr.raise`).
- Change a manual NCR deadline (`site.ncr.deadline.change`).
- Submit a Contractor shop drawing (`site.drawing.submit`).
- Review a Contractor shop drawing (`site.drawing.review`).
- Issue Site meeting minutes and follow-up minutes (`site.meeting.issue`, `site.meeting.followup.issue`).
- Reassign a claimed inspection to another eligible Site Engineer (`site.ir.reassign`).
- Record a Grade A/B decision and its accepted-quantity source (`site.ir.grade-a`, `site.ir.grade-b`).

The same current grant, appointment, record-scope, source-version, and duty-separation checks remain required after identity is confirmed. Existing idempotent retries remain valid only when their current authorization and exact source still pass.

## Acceptance

1. A missing or remapped CustomerAccountLoginIdentity between preflight and transactional execution returns the command's denied result.
2. No newly submitted record, command receipt, audit event, outbox event, or notification is added on denial.
3. A retry cannot disclose a historical result after the login mapping changes, including a prior inspection reassignment.
4. Successful unchanged submissions and retries retain their current wire contract and immutable history behavior.
5. Regression coverage simulates the mapping becoming unavailable at the in-transaction lookup and checks unchanged side-effect counts for the listed commands, including inspection reassignment and Grade A/B decision/quantity creation.

## Verification status

Implementation source and regression cases for the listed Site command paths are present, including reassignment denial/replay and Grade A/B decision denial after transaction-time identity loss. None have been executed. Bulk API/MySQL verification remains pending, so this specification does not close PL-03.
