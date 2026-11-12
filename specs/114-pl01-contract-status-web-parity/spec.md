# PL-01 — Contracts-phase web status parity

## Purpose

Keep the web contract boundary aligned with the existing Contracts phase API contract. Contract IDs and lifecycle states must pass through without arbitrary string acceptance or changed meaning.

## Sources of truth

- Notion PL-01 Done criterion: “OpenAPI or equivalent contracts and fixtures cover all five phases; same record IDs and status meanings are used by API and web.”
- Existing Contracts phase contract at `contracts/openapi/phases/contracts-phase.yaml`; its `ContractReadWire` detail schema defines the status enums used by this slice.
- PL-01 accepted coverage pins and fixtures. This slice must not change them.

## Scope

Constrain only the web representation and runtime parsing of the existing Contract summary fields:

- `state`: `Draft | Active`
- `programme_status` / web `programmeStatus`: `PendingApproval | BaselineLocked`
- `site_activation` / web `siteActivation`: `Locked | Available`

The API/OpenAPI contract remains authoritative. The project-contract list operation exposes `state` and `programme_status` as strings while `site_activation` is already an enum; the Contract detail schema defines exact enums for all three; and the handover response exposes `contract_state` and `programme_status` as strings. Runtime boundaries validate those string values against the Contract detail enums. Preserve the existing record ID exactly. Reject unsupported status strings at the web API boundary rather than silently accepting, coercing, or aliasing them. List-schema alignment remains outside this slice.

Do not alter API schemas, OpenAPI, fixture JSON, accepted evidence pins, project/contract lifecycle rules, or any Site/Design reference type. In particular, defer the observed `design.drawing-revision` versus `design-drawing-revision` naming discrepancy because its semantic distinction is unresolved.

## Current implementation

- The Contract detail OpenAPI schema defines the exact enums listed above; the project-contract list schema still exposes string status fields.
- The Contract-facing web declaration types use those exact literal unions without changing optional or null semantics.
- `bff.ts` delegates project-contract list payload handling to the runtime dashboard-data adapter. The adapter validates list values against the detail enums and returns `{ status: "unavailable" }` when a successful payload is malformed.
- `siteTeamContractSummary` is a separate local BFF boundary: it omits statuses from its output but validates the upstream single-Contract detail response against the same detail enums before projection. Malformed values use its established `{ status: "unavailable" }` handling without changing returned IDs or other data.
- The runtime dashboard data adapter and its existing script tests are the intended boundary for parity coverage.

## Required data

Use existing synthetic Contract objects and IDs in the web dashboard-data script fixtures. For each enum, cover the declared values and one unsupported sentinel value. Do not add real project data, credentials, new lifecycle values, or new API response fields.

## Acceptance criteria

1. Web Contract status declarations use literal unions identical to the Contracts OpenAPI enums.
2. The runtime adapter rejects an unknown Contract status instead of accepting an arbitrary string; `bff.ts` delegates to that adapter.
3. Supported values map unchanged from API response to web data; the Contract record ID is preserved byte-for-byte.
4. Regression test code covers the supported enum values and rejects an unknown value at the web boundary.
5. An unsupported `state`, `programme_status`, or `site_activation` produces the adapter's existing `{ status: "unavailable" }` malformed-payload result.
6. `siteTeamContractSummary` rejects a malformed upstream single-Contract status through its established `{ status: "unavailable" }` handling even though its output omits statuses, while preserving every returned ID and data field for valid responses.
7. No API, database, OpenAPI, fixture, accepted pin, or business workflow change is made.
8. The cross-phase Design/Site drawing-reference naming difference remains documented as an unresolved decision, not silently normalized.

## Dependencies

- PL-00 foundation.
- Existing Contracts phase OpenAPI contract.
- No user business-rule decision is required for this narrow type-validation slice.

## Intended files

- `apps/web/src/server/auth/dashboard-data.d.mts`
- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/scripts/dashboard-data.test.mjs`
- This spec folder (`spec.md`, `plan.md`, `tasks.md`)

## Deferred verification

- Run the focused dashboard-data script tests and any existing BFF adapter tests together in the later web bulk-verification phase.
- Run web lint and typecheck after the coding batch is complete.
- Compare the accepted PL-01 pins and fixture files before/after; they must be unchanged. The OpenAPI list-schema status fields remain unchanged and outside this slice.
- Deferred Site Team boundary verification: execute the BFF helper or route with valid detail-enum statuses and assert its returned contract ID is unchanged; separately supply an unsupported `state`, `programme_status`, and `site_activation` and assert `{ status: "unavailable" }`. The current `site-team-workspace.test.mjs` checks page source only and does not execute this helper.
- Run `git diff --check` during bulk verification.

No checks are run during the coding phase. PL-01 remains In Progress until all five phases, accepted contract coverage, broad API/web parity, and the task's full acceptance evidence are reviewed.
