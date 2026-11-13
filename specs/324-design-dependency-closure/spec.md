# D-06 Design coordination blockers

## Scope

Complete the project-scoped Design coordination dependency workflow with authorized recording and reasoned closure. Preserve the original issue disciplines, reason, responsible account, creator, and timestamp. Closure does not affect drawing approval, discipline freeze, tender readiness, payment, or any other module.

## Acceptance

- A currently authorized Consultant Project Director can record a dependency only for a discipline pair in the actor's current Design appointment and scoped grant.
- The responsible-person choices are limited to active Owner or appointed Design Consultant accounts that currently have exact `design.workspace.read` authority for both selected disciplines. The record command rechecks eligibility at write time; the choice endpoint is advisory.
- The form offers only currently recordable discipline pairs, loads eligible people after a pair is selected, and explains an empty candidate result without allowing arbitrary account IDs.
- Recording preserves idempotency and commits the issue record, command receipt, audit, and outbox message atomically. Duplicate command retries return the original record; changed command reuse conflicts.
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

- Task: D-06 / BA-D12 recording and closure slices.
- Base: `871fde2799244fd620e60cfe376220c8182203a6` on `dev`.
- API owns migration, service, repository, controller, route, and API regression sources, including current eligible-person discovery.
- Shared contracts own OpenAPI, schema, route inventory, and permission catalog.
- Web owns the typed BFF read/record/close actions, localized creation and closure forms, existing Design panel, and deferred regression sources.
- Required final checks: focused MySQL lifecycle/authorization tests, contract/OpenAPI/route validation, PHP static checks, web lint/typecheck/build, EN/AR authenticated browser walkthrough, and independent review.

## Recording and eligible-responsible follow-on — 2026-11-13

- **Implemented in source:** the dependency read model now supplies discipline pairs for which the current Consultant Project Director has `design.dependency.record` authority. A scoped candidate endpoint returns only active Owner or currently appointed Consultant accounts with current Design workspace-read authority for both selected disciplines. The write command still rechecks responsibility eligibility.
- **Implemented in source:** the Design workspace now has an EN/AR creation form with separate discipline selectors constrained to authorized pairs, an eligible-account selector, issue text, same-origin CSRF-protected submission, command idempotency, and visible loading/empty/denied/error feedback. A synthetic local-only Project Director preview identity is added behind the existing local login gates.
- **Identity catalogue prerequisite:** `consultant-project-director` is added as a project-only Consultant grant role and requires a Design appointment. The access-delegation source fixture and validator now cover the additive current 27-role catalogue; the historical PL-01 26-role verification snapshot is intentionally preserved.
- **Regression sources added:** API candidate scoping/revocation and invalid-query coverage, role-catalogue unit coverage, web session/decoder/command coverage, preview-login coverage, and UI route/localization source coverage.
- **Still open:** exact source drawing/transmittal linkage has no authoritative contract; no linkage is inferred. No tests, validators, formatting, static analysis, build, or browser walkthrough were run in this coding checkpoint. The goal remains coding-first, followed by the coordinated bulk pass and independent review.
