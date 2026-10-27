# Tender package publication

## Task checkpoint

- **Task:** T-01 / BA-T01 — versioned full-project or section tender package publication.
- **Owned scope:** Tender API module, its own migrations and focused tests, and the narrowly required Tender contracts, schemas, fixtures, and validators. No web change.
- **Required contracts:** `contracts/openapi/phases/tender.yaml`, Tender schemas and fixtures, the Design published freeze/readiness interface, `apps/api/AGENTS.md`, and repository contracts.
- **Starting revision:** `eacc924` on `feature/dashboard-login-action-gates`; the workcopy already contains unrelated uncommitted work which must be preserved.
- **Next dependency:** independent review and MySQL/concurrency validation after the local implementation and checks.

## Outcome

Provide a testable, project- and tenant-scoped Tender API workflow that creates and publishes an immutable, numbered, dated issued package for either a full project or a declared section.

## Proposed contract extension — owner review pending

The approved Tender publication route does not define how a complete draft package reaches the server. For this implementation, a minimal draft/create-or-update surface is **Proposed**, not approved, and is restricted to the BA-T01 package fields and the approved Tender architecture. Only a current Owner Procurement Manager may supply the package facts; the publication command issues the existing draft and never supplies values itself.

The proposal carries the selected scope, exact controlled document/drawing FileVersion references, and the required publication facts. Prices, bid-bond content, dates/deadlines, opening setup, penalty text/rules/rates/periods, and any other unresolved commercial or legal semantics are caller-supplied facts only. They have no defaults, are not evaluated, and must block publication when the accepted proposed package contract lacks them. The final field names, validation semantics, and the authoritative tender-preparer relation needed for a specific separation-of-duties rule require owner approval before this contract can be called approved.

## Non-negotiable rules

- Publication always rechecks, at its transaction boundary, the exact current freeze references for Architectural, Structural, MEP, Low Current, and Civil Design disciplines. Section-only packages do not weaken this all-five prerequisite.
- An issued package pins the exact controlled document and drawing FileVersion references. Bidder-visible reads return the pinned version, never a later mutable record.
- Package issuance is immutable. Addenda are new immutable issued versions and cannot alter a prior issued package.
- The command is idempotent for the same actor/request fingerprint and conflicts when a command ID is replayed with different material input.
- Actor, company/project scope, current role or grant, record state, tender eligibility, and separation-of-duties checks remain server-enforced. Controllers are translation-only; Tender never writes other modules' tables.
- The package, issued number/date, snapshots, audit evidence, command receipt, and durable internal outbox record commit atomically. An outbox record is not notification delivery.
- Missing required publication values are explicit blockers and produce no issue number, immutable version, audit entry, or outbox record.

## Boundaries

Do not invent or evaluate pricing, bid-bond amounts, deadlines, opening times or quorum, contract values, penalty formulas/rates/periods, signature rules, recipients, storage providers, or external delivery. Penalty text may be carried only when supplied by the accepted package contract. This slice has no real bid intake, payment, provider activation, or notification delivery.

## Required evidence

Cover authorized publication; each missing/stale/unfrozen freeze; incomplete fields with no persisted issuance evidence; exact version pinning; issued-version/addendum immutability; idempotent replay and changed-command conflict; tenant/project isolation; unauthorized and separation-of-duties denials; transaction/audit/outbox behavior; and applicable concurrency assumptions. Run focused and full API checks, Pint, PHPStan, contract validation, OpenAPI lint, isolated migration smoke, and `git diff --check`. State honestly if MySQL integration/concurrency cannot be verified.

## State

Implementation is in progress in the existing local workcopy. No commit, push, merge, branch change, deployment, or external provider action is authorized.
