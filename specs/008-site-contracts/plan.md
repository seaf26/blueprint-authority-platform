# Plan

1. Define closed Site aggregate/read/command/result/transition and derived v2-event schemas, referring to shared common definitions.
2. Write failing semantic tests for source-authoritative guards, idempotency, immutable grading, event bindings and privacy.
3. Add synthetic facts and a deterministic validator that derives every outcome from those facts rather than expected labels.
4. Add standalone scoped OpenAPI 3.1 paths for reads and explicit commands.
5. Validate local contracts, existing contract suites, OpenAPI document and whitespace; commit only owned files.

## Handoff interface

The serial integrator imports `validateSiteContracts` from `contracts/scripts/validate-site.mjs`; standalone command is `node contracts/scripts/validate-site.mjs` from repository root (or `node scripts/validate-site.mjs` from `contracts/`). No registration or aggregate OpenAPI change is made here.
