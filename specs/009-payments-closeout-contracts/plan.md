# Plan

1. Define flat, stable-ID, closed phase aggregate/read/command/result/transition
   schemas using workflow-common v1 and derived event-v2 bindings.
2. Define a deterministic synthetic fixture schema and fixture: authoritative
   supplied records/grants/current versions are inputs; the validator derives
   outcomes, payment amounts/status, reservations/application, and event effects.
3. Publish a standalone OpenAPI 3.1 proposal for scoped read and explicit command
   surfaces with conflict/idempotency/safe errors and examples.
4. Exercise positive and denied cases in a Node 22 test-first validator, then run
   local/accepted-contract/OpenAPI/diff checks.

## Handoff

The serial integrator must register `validatePaymentsCloseoutContracts` from
`contracts/scripts/validate-payments-closeout.mjs` and run
`node contracts/scripts/validate-payments-closeout.mjs`; it must not alter this
phase contract to solve cross-phase/runtime ownership.
