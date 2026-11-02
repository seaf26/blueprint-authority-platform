# Tasks

- [x] Record task brief, contracts, ownership, and explicit no-API boundary.
- [x] Add and observe a failing focused MySQL regression suite.
- [x] Implement locked, one-time bootstrap persistence, service, and command.
- [x] Run required focused checks and record exact evidence.
- [ ] Leave later protected grant/revoke API and dashboard blocked pending a
  production fresh-authentication, approval, and duty-separation protocol.

## 2026-10-28 checkpoint

- **Owned code:** IdentityAccess console/service/repository seams, one additive
  migration, focused MySQL tests, and this spec folder. No Tender setup HTTP,
  web, accepted contract pin, account, or real grant changed.
- **Red:** the new isolated-MySQL suite failed as intended because
  `identity-access:bootstrap-tender-setup` was absent. The append-only audit
  regression separately failed before its database trigger was added, and the
  rollback regression separately failed before rollback was made fail-closed.
- **Delivered:** a singleton locked state permits only one exact,
  owner-authorized bootstrap. It derives the Platform company from the existing
  active account, writes only the exact Tender setup role/permission and company
  scope, records `owner-authorized-bootstrap` audit provenance, and commits an
  outbox row with the grant in the same transaction. Exact retries return the
  stored effect; altered retries and all invalid/existing paths fail closed.
- **Replay correction:** input syntax remains required for every command
  invocation, while `effective-until` is validated only for a still-pending
  first execution. A matching consumed receipt now replays after its authority
  has expired without creating another grant, audit, or outbox row.
- **Normal-grant boundary:** only the bootstrap issuance kind may have no
  customer-account grantor; a database check rejects ordinary null-grantor rows.
  The immutable audit refuses update/delete and migration rollback refuses to
  discard a consumed bootstrap.
- **Remaining decision:** no protected later grant/revoke API or dashboard is
  safe until production fresh-authentication, independent approval issuance,
  actor/duty-separation, and replay/disclosure semantics are approved.

## Superseding owner decision — 2026-10-28

The later owner decision supersedes only the prior pending no-API boundary for
the catalog/criteria grant. The protected issue/revoke API is tracked separately
in `specs/100-protected-platform-tender-setup-admin/`; the bootstrap command,
its one-time receipt, and its unexecuted status are unchanged. Fresh-auth
challenge and final-administrator recovery remain unresolved boundaries.
