# Plan

1. Define closed internal phase commands and derived event-v2 bindings using
   workflow-common v1, plus separate public read/command DTOs in OpenAPI.
2. Define deterministic synthetic source snapshots for projects, companies,
   appointment, grants, IRs, IPC versions, bank records, penalties and closeout.
   The validator derives outcomes, payment balances, reservation/application,
   retry identity and event effects from each requested action.
3. Publish standalone OpenAPI 3.1 public selectors with FileVersion IDs only,
   scoped read, explicit commands, conflict/idempotency and safe errors.
4. Exercise positive and denied cases in a Node 22 test-first validator, then run
   local/accepted-contract/OpenAPI/diff checks.

## Handoff

The serial integrator must register `validatePaymentsCloseoutContracts` from
`contracts/scripts/validate-payments-closeout.mjs` and run
`node contracts/scripts/validate-payments-closeout.mjs`; it must not alter this
phase contract to solve cross-phase/runtime ownership.
