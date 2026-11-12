# Site commencement transaction-time identity recheck

## Task brief

- **Status:** implementation slice in progress; regression source is deferred to the coordinated bulk pass.
- **Task:** PL-03 — revalidate current user-to-customer-account identity before Site team-member commencement can read a command receipt or persist a commencement.
- **Starting revision:** `5470a1d` on `feature/blueprint-completion`; preserve all existing dirty worktree paths.
- **Owned files:** `RecordSiteTeamMemberCommencement`, `SiteTeamApprovalTest`, this spec, and the full-completion plan.
- **Required authority:** authenticated `User`, current `CustomerAccountLoginIdentityRepository` mapping, active `CustomerAccount` and company, exact Contract and team-member scope, and existing current `site.team.member.commence` grant.
- **Next dependency:** include the new regression in the Site/API/MySQL bulk suite, then fresh independent review of the PL-03 command-replay set.

## Problem

The command service resolved the authenticated User's Customer Account before opening its transaction. Inside the transaction it checked Contract scope and current scoped permission, but retained the earlier account object. If the login identity mapping changed between those steps, the command could continue using an account that was no longer current.

## Acceptance criteria

1. Resolve the current account mapping again inside the transaction before Contract lookup, command-receipt lookup, or persistence.
2. Continue only if the transactional account exists and has the same account and company IDs as the initial preflight result.
3. On a missing or changed mapping, return the existing concealed `CONTRACT_NOT_FOUND` response and write no commencement, audit, or outbox record.
4. Keep the existing exact scoped role, Contract, Consultant approval, and immutable receipt behavior unchanged.

## Verification source

`SiteTeamApprovalTest` supplies a synthetic login-identity repository sequence that returns the Contractor account for preflight and no mapping inside the transaction. It expects denial and zero commencement/audit/outbox records. Run it with the Site/API/MySQL bulk verification; do not report it as passing before execution.

## Scope limits

No identity route, grant, role, roster, approval rule, commencement date, or external effect is changed. This is a transaction-time identity freshness correction only.
