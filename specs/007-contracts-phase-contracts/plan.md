# Plan

1. Define closed phase aggregate/read/command/result/transition schemas and a
   fixture schema that separates supplied authority facts, command, and derived
   expected outcome.
2. Add deterministic semantic validation for LOA provenance, signature and
   handover activation, scoped configured-submitter/reviewer rules, baseline
   and field eligibility. It must fail closed for missing decisive facts and
   never trust client actor/role/state claims.
3. Bind valid events to the shared v2 envelope and emit a standalone OpenAPI
   3.1 candidate with scoped reads and explicit guarded commands.
4. Prove valid and adverse cases with focused Node tests and standalone
   schema/OpenAPI checks. The serial integrator registers this phase later.

## Integration interface

The phase exports `validateContractsPhase({ overrideFixture?: object })` from
`contracts/scripts/validate-contracts-phase.mjs`; its standalone command is
`node contracts/scripts/validate-contracts-phase.mjs` from repository root.
The phase OpenAPI is `contracts/openapi/phases/contracts-phase.yaml`. It has no
runtime HTTP implementation or aggregate-OpenAPI registration.
