# Protected Platform Tender setup administration

## Task brief

- **Goal:** Allow a currently authorized Platform operator to issue or revoke
  only the existing Tender catalog/criteria administration grant.
- **Base:** Identity candidate `8f048fa1cb3b7c2c9f26715fcd52a4455fea7e46`.
- **Owned files:** IdentityAccess protected Platform setup authority API,
  repository/policy/service, migrations, MySQL feature tests, OpenAPI, and this
  task's evidence. No Tender or web implementation.
- **Required contracts:** `specs/087-tender-setup-administration/spec.md`,
  `specs/099-platform-tender-bootstrap/spec.md`, and the approved exact grant
  vocabulary `platform-tender-operations` / `tender.setup.manage`.
- **Checks:** Focused feature tests against a disposable MySQL schema, Pint,
  scoped PHPStan, OpenAPI lint/contract checks, and `git diff --check`.
- **Next dependency:** Implement and verify only the user-approved,
  Platform-company-scoped protected issue/revoke path; keep the one-time
  bootstrap unexecuted.

## Superseding owner decision — 2026-10-28

The later owner decision supersedes the earlier `specs/099` sentence that
excluded an HTTP grant/revoke endpoint. The protected Platform admin flow may
issue and revoke only the existing `platform-tender-operations` role with the
single `tender.setup.manage` permission. The caller and recipient must be
active accounts of the same active Platform company. The stored scope is that
Platform company; project, tender, contract, non-Platform company, and any
additional permission scope is forbidden. No customer-company business access
or Tender lifecycle authority is implied.

The first protected administrator remains established only by the
one-time owner-authorized bootstrap in spec 099. This API does not execute or
replace bootstrap. A bootstrap-derived active grant is required on every
request; successors receive an ordinary grant naming the current grantor. An
actor cannot issue to or revoke themself. The endpoint changes only this exact
catalog/criteria permission for another Platform account. It does not change
account, company, subscription, or unrelated grants.

No accepted rule defines a final-administrator safeguard or a separate
production fresh-authentication/approval challenge for each later grant
change. This implementation adds no self-management and no broader platform
administrative capability; the current Passport-authenticated actor and
current database authority are rechecked for each command. Final-admin
recovery and stronger per-change authentication remain unresolved.

## Required evidence

Synthetic MySQL allow/deny coverage must demonstrate unauthenticated and
ordinary company-administrator denial, exact bootstrap-derived authority,
Platform-only target/scope, expired or revoked grant denial, self-grant
denial, attempted scope expansion denial, exact issue/revoke behavior,
append-only audit/outbox atomicity, and direct history/audit mutation denial.
