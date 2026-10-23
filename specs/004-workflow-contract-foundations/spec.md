# Workflow contract foundations (candidate checkpoint)

## Scope

Define a small shared vocabulary and synthetic reference fixture for future phase owners. This is a candidate contract checkpoint, not a runtime workflow, authorization engine, storage adapter, outbox worker, or PL-01 completion.

## Acceptance criteria

- Commands carry an exact target/business reference, expected concurrency version, an evidence-reference array (empty when none applies), and an opaque retry key plus fingerprint when retry semantics are required. Actor and grant facts are fixture authority, never caller input.
- An evidence reference binds an immutable `FileVersion` identity, opaque object version, checksum, project/company/contract/tender scope, and owning business revision. A later upload is a new file version and cannot rewrite an issued reference.

The v2 command/event is an **internal normalized contract**, extended by each
phase's closed source/transition payload and producer binding. It is not an
HTTP request DTO. Public operations accept only application selectors and
legitimate business inputs; the server resolves actor, current grant, source
record/version, and complete FileVersion pins. A downstream consumer retains
the upstream evidence's original owning revision and scope, then checks its
own permitted project/contract relation. It must not re-parent the evidence
to a downstream record or empty a required evidence array to make a public
projection safe. `ScopeRef.companyId` and event attribution identify context,
not stand-alone authority.
- Event envelope v2 has stable identity/type/schema version, producer, exact source/version, scope, occurred/recorded time, attribution, correlation/causation, and a closed typed phase payload. It never exposes provider tokens, raw storage paths, IP/audit values, session/grant records, legal-signature claims, sealed financial values, or broad recipient lists.
- Synthetic transitions distinguish supplied facts/inputs, expected outcome, emitted IDs, and forbidden effects. Their outcome is independently derived from the supplied facts.
- Completed identical retries return historical result/event identity only while current source access remains; an identical completion is not rejected as stale by its own commit. The same key with different facts conflicts. A new stale command is denied.
- Rollback yields no committed event; redelivery keeps the same event ID; consumer progress is consumer-specific so one success cannot acknowledge another failure.

## Criterion mapping

Each row is partial contract evidence. The named assertion runs through the Node 22 master entry point; the implementation task and runtime gate remain separate. The fixture's grant and record facts are synthetic inputs, not a complete appointment, entitlement, duty, or live scope policy.

| Exact criterion | Named contract assertion | Downstream task and gate | Uncovered remainder |
| --- | --- | --- | --- |
| BA-C04 AC1 | `WF-ISSUE-COMMITTED` checks event actor, source, causation and versions; v2 schema requires server times and closed attribution. | PL-06; persisted audit action test. | IP, real server actor/role capture, before/after versions for each action, and all action kinds. |
| BA-C04 AC2 | `BusinessVersionRef` and pinned `issuedEvidenceRefs` retain old references in `WF-WRONG-EVIDENCE-REVISION-DENIED`. | PL-05/PL-06; correction and history test. | Linked correcting record/decision and preserved original audit event. |
| BA-C04 AC3 | Closed v2 event shape has no edit/delete command. | PL-06; API/UI denial and immutable storage test. | Denial to every actor, including administrator, is unproven. |
| BA-C05 AC5 | `WF-ISSUE-COMMITTED` binds one result/event; `WF-ROLLBACK-HAS-NO-EVENT` requires no event IDs. | PL-16; MySQL atomic transaction/outbox and delivery test. | Actual rollback, durable commit, worker and designated channels. |
| BA-C05 AC6 | `WF-IDENTICAL-COMPLETED-RETRY`, `WF-IDEMPOTENCY-KEY-CONFLICT`, `WF-REDELIVERY-RETAINS-EVENT-IDENTITY` and per-consumer progress checks. | PL-16; worker crash/retry/deduplication test. | Retry store, channel acceptance uncertainty, operational failure visibility and delivery guarantee. |
| BA-C05 AC7 | `WF-REVOKED-PRIVATE-RESULT-DENIED` compares a historical completion to a current revoked grant. | PL-04/PL-16; current grant at delivery/open test. | Live appointment/entitlement policy, reassignment, content/attachment and recipient checks. |
| BA-C07 AC2 | `WF-ISSUE-COMMITTED` compares the event and command to pinned `issuedEvidenceRefs`. | PL-05; persisted issue and reopen test. | Package UI and durable issue history. |
| BA-C07 AC3 | `WF-WRONG-EVIDENCE-REVISION-DENIED` derives denial from a later known file version that differs from the issue pin. | PL-05; upload and old-package retrieval test. | Source storage and preservation through real uploads. |
| BA-C07 AC5 | `EvidenceRef` requires `fileVersionId`, opaque `objectVersionId`, checksum, scope, and exact owner revision; forged identity and scope tests reject mismatches. | PL-05; private object-store/version test. | Upload metadata, S3 version proof and immutable storage. |
| BA-C07 AC6 | Current grant check precedes historical private replay in `WF-REVOKED-PRIVATE-RESULT-DENIED`. | PL-04/PL-05/PL-15; every-request access and short-lived URL test. | API/export/viewer policy, revocation race, derivative/PDF access and link expiry. |
| DEC-12 | No legal signature effect appears in these contracts. | PL-06 and legal review gate. | Signature method, Egyptian contract terms and legal effect. |
| DEC-25 | Exact source/object version and scope are pinned; wrong evidence is denied. | PL-05/PL-15; derivative/fallback version and viewer-access test. | Autodesk derivative, same-version PDF, private download and request-time policy. |
| DEC-26 | Rollback, stable redelivery and independent consumer progress are asserted. | PL-16; durable outbox, retries and current-recipient test. | Live delivery, recipient matrix, worker recovery and optional chat. |

BA-C08 concerns portfolio counts and role queues; BA-C09 concerns project creation, appointment and Design workspace. This slice does not satisfy either story.

## Explicit non-decisions

Key lifetime/scope/fingerprint algorithm, retention, in-flight reconciliation, production locking/retry budgets, signature/legal method, lifecycle branches, and commercial values remain unselected. Field and event names are proposed engineering conventions pending owner review.
