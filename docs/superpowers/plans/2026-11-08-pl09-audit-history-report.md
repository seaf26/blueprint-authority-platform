# PL-09 immutable audit history checkpoint report

## Acceptance map

| Acceptance | Current boundary | Checkpoint result |
| --- | --- | --- |
| Actor, role, organisation, IP, server time, record, versions, and decision are retained | `AppendSharedAuditEvent` validates the approved envelope and overwrites caller-supplied recorded time with server UTC time | Existing behavior retained. |
| Audit history is append-only | MySQL update and delete triggers reject mutation of `shared_audit_events` | Existing behavior retained. |
| Each source record version has one immutable event | The `shared_audit_record_version_once` unique index covers record type, record ID, and after version | Added focused regression. |
| Event provenance and outbox commit with the domain mutation | `ScopedAccessGrantService` appends the audit event and inserts the outbox record using the same event ID inside its domain transaction | Existing behavior retained. |
| Scope is exact and MySQL remains authoritative | Envelope validation checks scope shape and source-version transitions before MySQL persistence | Existing behavior retained. |

## Exact gap and change

The shared audit table already had two uniqueness guarantees: `event_id` and the source tuple `(record_type, record_id, after_version)`. The focused persistence tests covered append-only update/delete behavior but did not independently prove that a new event ID cannot duplicate an already recorded source business version.

`test_audit_events_reject_a_duplicate_source_record_version_with_a_new_event_id` first appends a valid event, then tries to append the same source record/version with a different event ID. It requires the `shared_audit_record_version_once` database constraint and asserts that only the original event remains. No runtime behavior, schema, or contract changed.

## Paths changed

- `apps/api/tests/Feature/Foundation/SharedAuditEventPersistenceTest.php`
- `docs/superpowers/plans/2026-11-08-pl09-audit-history-report.md`

No OpenAPI, schema, fixture, export route, retention policy, or permission contract change was needed.

## Tests and checks

- Added one Foundation feature-test source for duplicate source-version rejection with a distinct event ID.
- Tests, database, Redis, build, browser, and contract validation were not run, per the batch instruction.
- Only changed-PHP syntax and scoped diff/whitespace hygiene are to be run for this checkpoint.

## Policy gates and limits

- Auditor export, its authorization scope, retention policy, legal-signature method, and same-version signature invalidation remain separate PL-06 work.
- The audit writer still requires a domain transaction; Identity grant audit and transactional outbox semantics remain unchanged.
- PL-09 remains open and is not claimed complete.
