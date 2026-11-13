# D-06 Design coordination blocker closure

## Scope

Complete the existing project-scoped Design coordination dependency workflow with a reasoned closure. Preserve the originally recorded disciplines, issue reason, responsible account, creator, and timestamp. Closure does not affect drawing approval, discipline freeze, tender readiness, payment, or any other module.

## Acceptance

- A currently authorized Consultant Project Director can close an open dependency in the same project and Design appointment scope with a non-empty resolution and expected record version.
- A successful close changes the state to `closed`, increments record and business versions once, and records the resolution, closing actor, and server timestamp.
- The original issue fields remain unchanged and visible. The audit event, command receipt, dependency update, and outbox message commit atomically.
- Exact command retries return the original result without duplicate audit/outbox effects; changed reuse conflicts. Stale versions, closed records, revoked authority, other project IDs, and unauthorized roles cannot mutate state.
- Owner and currently permitted Design readers can still list the record. Only a currently authorized closer is offered the close control; Owner readers retain a read-only view.
- English and Arabic screens show the issue and closure details with locale-formatted timestamps, and retain explicit loading, empty, inaccessible, and unavailable states.

## Boundaries

- No automatic escalation, ageing/SLA, notifications, export, freeze/readiness effect, or downstream workflow effect is introduced.
- The current dependency record has no authoritative link to a drawing, transmittal, or other source record. Do not invent one; exact source-record linkage remains open.
- Tests and bulk validation are added to the coordinated final verification and are not run during this coding batch.

## Implementation brief

- Task: D-06 / BA-D12 closure slice.
- Base: `871fde2799244fd620e60cfe376220c8182203a6` on `dev`.
- API owns migration, service, repository, controller, route, and API regression sources.
- Shared contracts own OpenAPI, schema, route inventory, and permission catalog.
- Web owns the typed BFF action, localized close form, existing Design panel, and deferred regression sources.
- Required final checks: focused MySQL lifecycle/authorization tests, contract/OpenAPI/route validation, PHP static checks, web lint/typecheck/build, EN/AR authenticated browser walkthrough, and independent review.
