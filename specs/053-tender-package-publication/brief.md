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

## T-01 publication-manifest integrity checkpoint (2026-11-07)

- **Exact scope:** fail closed when an Owner reuses one controlled `FileVersion` in more than one supplied publication role (BOQ, conditions, specifications) or when an issued drawing pin duplicates any other package pin. This is a manifest-integrity correction only; it does not change the publication route, fields, roles, deadlines, package scope, document register, or Design-freeze policy.
- **Acceptance:** before any Tender, issue number, audit entry, command receipt, or outbox record is written, a duplicate exact FileVersion across the proposed package selection must return the existing blocked outcome with a `file-version-duplicated` blocker carrying that `fileVersionId`. A successful issued manifest retains every supplied required role and every freeze drawing pin exactly once; it must never silently discard a submitted role.
- **Current source state:** the duplicate-pin gap is addressed in `TenderPackagePublicationService::blockers()` before publication writes. `duplicatePackagePinIds()` counts the complete unsuppressed package-pin list, including penalty rules and all Design freeze drawing pins, and returns the sorted repeated FileVersion IDs as `file-version-duplicated` blockers. Existing API regression sources cover cross-role duplicates and BOQ/drawing duplicates with no package, manifest, command, audit, or outbox persistence; an additional deferred regression now covers repeating a FileVersion within one conditions list. This is source-level evidence only; the lifecycle checks and independent review remain pending.
- **Dependencies and owned files:** `specs/006-tender-contracts/spec.md` (publication selection must agree and duplicates fail closed), `contracts/openapi/phases/tender.yaml` (existing publication guard response), `apps/api/app/Modules/Tender/Services/TenderPackagePublicationService.php` (transaction-bound guard), and the focused Tender publication test fixture. No cross-module table write, migration, or new browser/API surface is needed.
- **Synthetic preview roles and data:** use the existing synthetic current Owner Procurement Manager, project, five current Design freeze references, and current BOQ/conditions/specifications source records. The negative case reuses the synthetic current BOQ `file_version_id` as a second conditions or specifications selection; no live document, monetary value, bid, opening, signature, email, or provider record is involved.
- **Deferred verification:** per the current owner instruction, do not run or update automated API, MySQL, OpenAPI, static-analysis, web, browser, or contract checks in this batch. The required later bulk check must prove the duplicate guard, no-persistence behavior, ordinary publication, idempotent replay, tenant scope, and existing all-five-freeze gate.
- **Unresolved decisions:** none for this integrity correction. The existing proposed draft/publish contract, the authoritative section register/BOQ-line mapping, financial-envelope protection, opening method, provider delivery, and owner review of the broader T-01 workflow remain outside this checkpoint.

## T-01 proposed publication-contract alignment checkpoint (2026-11-07)

- **Approved scope:** align the existing proposed Owner publication request across its Laravel controller, Tender OpenAPI, JSON companion schema, synthetic fixture, semantic validator, and source regressions. The authoritative runtime body remains the existing snake_case request to the published-package route: selected `work_field_id`; `scope.kind` of `full_project` or `sections`; a declared single `scope.section_refs` value for a section package; one exact `boq_file_version_id`; exact conditions/specifications file-version lists; supplied penalty text, bid-bond facts, format map, per-category `required_evidence_expiry` map, prequalification facts, bid deadline, and opening time. The idempotency key remains an HTTP header, not an invented body field.
- **Section decision:** a section package carries only its declared section reference and the selected exact BOQ FileVersion. This checkpoint makes no claim that the platform partitions, interprets, prices, validates, or maps individual BOQ lines to that section. The current all-five Design-freeze gate continues to apply unchanged.
- **Authority and outcomes:** only the current Owner Procurement Manager with the existing project/company scope may publish. Existing `published`, replay, conflict, denied, inaccessible, invalid, and blocked guard outcomes remain authoritative. The map introduced by T-02 is part of the immutable proposed publication configuration and must contain one boolean for each required evidence category (and `bidBond` only when that bond is required).
- **Acceptance:** all contract representations use the same runtime field names and scope values; the JSON schema accepts the exact current controller body including expiry requirements; OpenAPI expresses the matching request and guard/error response shapes; fixture and semantic validator carry the declared section/BOQ facts and expiry map without inventing line-level semantics; and source regressions characterize valid full-project/section payloads plus missing, extra, or wrong expiry-map entries and the existing guard outcome shape.
- **Explicit non-decision / closure gate:** no authoritative persisted tender-preparer relation exists. Therefore no maker-checker or preparer/publisher separation rule may be invented or claimed. T-01 cannot be marked complete until the Owner approves that relation and the resulting separation rule, in addition to deferred bulk verification and Owner review.
- **Runtime alignment source correction:** Laravel now requires the `boq_file_version_id` property to be present while still accepting explicit `null` for the existing publication blocker. This matches the OpenAPI and JSON command schemas, which require the property and reserve `null` for a deliberate blocked outcome. A source regression asserts omission is rejected before any package, document-manifest, or command persistence. Verification remains deferred; no check was run for this source change.
- **Deferred verification and boundaries:** no automated API, MySQL, contract, OpenAPI, static-analysis, web, browser, seed, commit, push, merge, deployment, financial opening, award, LOA, signature, email, or provider action runs in this batch. Financial opening and award remain disabled.

## T-01 duplicate FileVersion guard and request-shape checkpoint (2026-11-16)

- The transaction-bound duplicate guard counts exact package pins across BOQ, optional penalty-rules provenance, conditions, specifications, and every drawing from all five current Design freezes. A duplicate returns `file-version-duplicated` before package issuance, issue numbering, receipt, audit, or outbox persistence. Section packages retain their supplied section reference and exact BOQ FileVersion; no BOQ-line allocation is inferred.
- The current proposed request shape is aligned across the API, OpenAPI, companion JSON schema, and synthetic fixture, including optional `penalty_rules_file_version_id` and `alternatives_allowed`. Repeated condition/specification IDs remain schema-valid so the API can return its established publication guard outcome instead of a request-shape error.
- Source regressions cover conditions/specifications duplicates, repeated entries in each list, and BOQ/conditions/specifications reuse of a Design drawing FileVersion, with no publication side effects.
- Owner Procurement Manager authorization, the all-five-discipline current Design freeze check, exact section/BOQ pinning, immutable issues, tenant/project scope, replay/conflict behavior, and atomic audit/outbox behavior remain unchanged.
- Verification remains deferred by the active task instruction. The proposed contract still awaits Owner review; no authoritative tender-preparer relation or separation rule is invented. T-01 remains open.
