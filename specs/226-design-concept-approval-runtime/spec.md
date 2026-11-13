# Design architectural concept submission and approval

## Purpose

Complete the existing project-specific Architectural concept gate with a durable, exact-version submission and decision history. The existing Design contract already names `design.concept.submit`, `design.concept.approve`, `design.concept.approved`, and the `design.concept` source record. This runtime slice uses those permissions only when explicitly present in a current project-scoped grant; it creates or seeds no grant.

## Authority and boundary

- Every command resolves the current authenticated CustomerAccount and requires a current project-scoped permission plus an active Design appointment for the actor's company and role. A missing or stale grant, appointment, account, project, or FileVersion fails closed.
- Submission requires `design.concept.submit`; decision requires `design.concept.approve`. No role is hard-coded into the new capability: the explicit permission grant is the authority source, and the current role is retained for audit attribution.
- Read of the project concept history requires the existing `design.workspace.read` project scope and active Design appointment.
- The default `DatabaseSeeder` grants neither permission. The explicitly invoked, loopback-database-only Design preview seeder grants `design.concept.submit` only to the synthetic Consultant discipline engineer and `design.concept.approve` only to the synthetic Owner technical reviewer. These grants are project-scoped to the existing synthetic project; production and shared seed paths remain unchanged.
- No policy about contracts, fees, signatures, or external notification is introduced.

## Lifecycle and exact source

1. A submitter uploads one private source file for an Architectural concept. The runtime creates a new immutable concept submission with a monotonic project sequence and binds the generated `design.concept` FileVersion to that exact record and business version.
2. Each submission begins in `pending-review`. The submitter cannot replace its file. A new submission creates a new record and preserves all earlier submissions and decisions.
3. An approver records one immutable decision (`approved` or `revise`) against the exact current submission ID, business version, and FileVersion ID. A revised submission does not count as approved. A later submission starts a new decision cycle.
4. If the project gate is enabled, formal issue of any transmittal containing an Architectural revision requires the latest submitted concept to have an exact `approved` decision. The same Design project lock serializes concept changes, gate changes, and issue. The issue stores a durable link to the precise concept submission and approval decision before allocating its issue number.
5. If the project gate is enabled, formally submitting an Architectural drawing revision requires that same exact approved concept and atomically stores an immutable link to its submission, decision, FileVersion, and business version. Concept history projects the linked drawing submissions. A disabled gate permits drawing submission without a concept link; unset remains fail-closed.
6. If the gate is disabled, the existing transmittal issue path proceeds without concept approval. If unset, it remains blocked. Non-Architectural transmittals do not consult the gate.

## HTTP shapes

- `POST /api/v1/projects/{projectId}/design/concepts` accepts a multipart file and `command_id`; only the authenticated actor and server set scope, record IDs, versions, and timestamps.
- `GET /api/v1/projects/{projectId}/design/concepts` returns a bounded, closed history projection with submission ID, sequence, exact FileVersion ID, business version, submission time, latest immutable decision state, linked drawing submission/revision references, and boolean submit/decide capabilities derived from current authority. Each concept includes at most 100 newest linked drawings, the exact linked-drawing count, and a truncation flag; this preserves all link records while preventing a single concept from making history unreadable. It returns no storage locator, checksum, or bytes.
- `POST /api/v1/projects/{projectId}/design/concepts/{conceptId}/decisions` accepts `command_id`, exact `business_version`, exact `file_version_id`, and `decision` (`approved` or `revise`). Unknown fields are rejected. Reuse with identical input returns the original receipt; changed input conflicts.
- `GET /api/v1/projects/{projectId}/design/concepts/{conceptId}/files/{fileVersionId}/content` streams only the file pinned to that exact concept and business version to a current Architectural Design workspace reader. Delivery is private/no-store, audited, and marked complete only for a complete byte stream. The dashboard previews it in a sandboxed iframe and offers a same-origin open-file link.

## Persistence and transactions

- Design owns all concept submission, decision, command receipt, transmittal-to-concept-link, and drawing-submission-to-concept-link tables.
- Submission and decision facts are append-only. Each accepted command, its receipt, audit event, and typed outbox event commit atomically.
- The project concept-gate lock row serializes sequence allocation, decisions, gate-setting changes, and transmittal issue. Recheck live authority inside each write transaction and before replaying a receipt.
- An issued Architectural transmittal stores the exact concept submission and decision IDs, file version, and business version in a Design-owned link record. An enabled-gate Architectural drawing submission stores the same exact facts in an immutable Design-owned link record; disabled submissions intentionally do not. No issue number, transmittal mutation, issue outbox event, or drawing submission record is written when the exact current approval is absent.

## Synthetic acceptance cases

Use the existing synthetic Design project and companies/accounts in `DesignDisciplineLeadAssignmentTest.php`. Tests continue to create explicit test-local submit/approve grants. The separate opt-in local Design preview seeder grants these permissions only to its two synthetic roles and is not called by `DatabaseSeeder`. Cover exact success and replay; changed command-ID reuse; missing/revoked/expired/wrong-project permission; missing Design appointment; wrong-company, wrong-project, stale business version, wrong FileVersion owner, and non-current concept denial; `revise` then new submission; latest-version approval; issue enabled/unset/disabled and non-Architectural bypass; and proof that blocked issue does not allocate a number or emit audit/outbox. Both normal idempotent replay and database-conflict recovery must revalidate current authority and the exact submission, FileVersion, business version, and immutable decision facts before returning a receipt.

## Acceptance and verification boundary

Update the Design OpenAPI, JSON Schema, fixture, route inventory, and BFF parsers/types together. Add API and web regression sources during implementation. Do not run tests, migrations, validators, lint, typecheck, build, or browser walkthrough until the coordinated bulk pass. No live accounts, concept files, external services, signatures, or provider effects are used.

## Implementation checkpoint — 2026-11-11

Both normal replay and query-exception recovery now check that the immutable decision matches the current project submission, exact FileVersion/business version, and decision value after revalidating current approver authority. Regression source covers an identical replay, changed decision under the same command ID, and retry denial after grant revocation without additional decision/audit/outbox writes. This source is unverified until the coordinated bulk pass.

## Local preview role access — 2026-11-11

The explicitly invoked, loopback-only `design:preview-seed` path now gives the synthetic Consultant discipline engineer the project-scoped `design.concept.submit` permission and the separate synthetic Owner technical reviewer the project-scoped `design.concept.approve` permission. When a recognized older permission set is upgraded, both `grant_version` and `record_version` advance from 1 to 2 so cached authorization can observe the change. Fresh current grants at 1/1 and upgraded grants at 2/2 are accepted on rerun; unexpected combinations fail closed. The default `DatabaseSeeder` remains unchanged. Added deferred seeder-safety regression sources. No tests, seed commands, or browser walkthroughs were run; include concept submission/review authorization and local-seeder scope in bulk verification. Design concept behavior remains open pending the full lifecycle and review gates.
