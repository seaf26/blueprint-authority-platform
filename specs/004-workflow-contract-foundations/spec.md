# Workflow contract foundations (candidate checkpoint)

## Scope

Define a small shared vocabulary and synthetic reference fixture for future phase owners. This is a candidate contract checkpoint, not a runtime workflow, authorization engine, storage adapter, outbox worker, or PL-01 completion.

## Acceptance criteria

- Commands carry an exact target/business reference, expected concurrency version, immutable evidence references, and an opaque retry key plus fingerprint when retry semantics are required. Actor and grant facts are fixture authority, never caller input.
- An evidence reference binds an immutable `FileVersion` identity, checksum, and owning business revision. A later upload is a new file version and cannot rewrite an issued reference.
- Event envelope v2 has stable identity/type/schema version, producer, exact source/version, scope, occurred/recorded time, attribution, correlation/causation, and a closed typed phase payload. It never exposes provider tokens, raw storage paths, IP/audit values, session/grant records, legal-signature claims, sealed financial values, or broad recipient lists.
- Synthetic transitions distinguish supplied facts/inputs, expected outcome, emitted IDs, and forbidden effects. Their outcome is independently derived from the supplied facts.
- Completed identical retries return historical result/event identity; an identical completion is not rejected as stale by its own commit. The same key with different facts conflicts. A new stale command is denied.
- Rollback yields no committed event; redelivery keeps the same event ID; consumer progress is consumer-specific so one success cannot acknowledge another failure.

## Criterion mapping

| Source criterion | Candidate evidence | Remainder not established |
| --- | --- | --- |
| BA-C04 AC1 | `event-envelope/v2`, `WF-ISSUE-COMMITTED`, validator event/source checks | No persisted audit record, IP capture, actual server action, or runtime before/after history. |
| BA-C04 AC2 | `BusinessVersionRef`, immutable `EvidenceRef`, `WF-WRONG-EVIDENCE-REVISION-DENIED` | No correction endpoint or linked business-record persistence. |
| BA-C04 AC3 | Closed event schema excludes event mutation fields; `WF-ROLLBACK-HAS-NO-EVENT` | No API/UI denial or immutable audit storage. |
| BA-C05 AC5 | `WF-ISSUE-COMMITTED`, `WF-ROLLBACK-HAS-NO-EVENT`, stable `eventId` | No actual database transaction, outbox, or message delivery. |
| BA-C05 AC6 | completed-retry facts, `WF-IDENTICAL-COMPLETED-RETRY`, `WF-IDEMPOTENCY-KEY-CONFLICT`, `WF-REDELIVERY-RETAINS-EVENT-IDENTITY`, consumer progress | No retry store, worker, channel, visibility, or operational failure state. |
| BA-C07 AC2 | exact `FileVersion` and business-version references in fixture/event | No package UI or persisted issue/reopen path. |
| BA-C07 AC3 | `WF-WRONG-EVIDENCE-REVISION-DENIED`; file versions remain distinct | No object-store implementation or retrieval route. |
| BA-C07 AC5 | private immutable evidence references, checksum, exact owner revision | No S3-compatible upload/object-version persistence. |
| BA-C07 AC6 | `WF-REVOKED-PRIVATE-RESULT-DENIED` | No real current-permission check, short-lived URL, viewer, cache, or export service. |
| DEC-12 | no legal signature claim or method is modelled | Egyptian legal/signature review remains required. |
| DEC-25 | immutable private source/version reference and re-authorisation fixture fact | derivative/PDF fallback and each-request authorization are future work. |
| DEC-26 | after-commit versus rollback, deduplication and consumer progress examples | transactional outbox worker, scoped recipient resolution and direct chat remain future work. |

## Explicit non-decisions

Key lifetime/scope/fingerprint algorithm, retention, in-flight reconciliation, production locking/retry budgets, signature/legal method, lifecycle branches, and commercial values remain unselected. Field and event names are proposed engineering conventions pending owner review.
