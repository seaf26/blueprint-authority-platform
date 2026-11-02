# Tasks

- [x] Write and observe failing isolated-MySQL route tests for issue and revoke.
- [x] Implement current Platform authority policy, module repository/service,
  thin authenticated controllers, and exact HTTP/OpenAPI contracts.
- [x] Enforce exact Platform-only role/permission/scope shape in MySQL and
  append-only audit/history; commit grant, audit, and outbox atomically.
- [x] Run focused MySQL tests, scoped Pint/PHPStan, OpenAPI checks, and diff
  review; record exact evidence and unresolved policy limits.

## Supersession record

This task implements the 2026-10-28 owner decision recorded in `spec.md`, which
supersedes only the former no-HTTP-endpoint boundary in
`specs/099-platform-tender-bootstrap`. The one-time bootstrap's conditions and
its unexecuted status remain unchanged.
