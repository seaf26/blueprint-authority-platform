# Plan

1. Review every owned candidate file against exact BA-E acceptance criteria and the accepted identity, project, grant, workflow and event schemas.
2. Correct source-authoritative guards, multi-company appointment and grant binding, evidence pins, independent concurrency versions, immutable decision and quantity links, retry facts, verified SLA clocks and explicit NCR closure.
3. Validate allowed, denied and corrupt fixture variants with Node 22. Keep unresolved product branches fail-closed or data-only.
4. Expose public FileVersion selectors through the standalone OpenAPI while retaining full immutable pins in internal commands/events; validate bundled examples and private-field rejection.
5. Run the inherited master test and fixture/API checks, standalone OpenAPI lint/bundle, diff check, then commit only owned files. Record exact criterion gaps for serial integration and Seaf review.

## Handoff interface

The serial integrator imports `validateSiteContracts` from `contracts/scripts/validate-site.mjs`; standalone command is `node contracts/scripts/validate-site.mjs` from repository root (or `node scripts/validate-site.mjs` from `contracts/`). The phase schema IDs are `site-contracts/v1` and `site-fixture/v1`. No central registration or aggregate OpenAPI change is owned here.

## E-01 reassignment authority checkpoint — 2026-11-09

Reassignment is now limited to a current Resident Engineer with the existing
contract-scoped `site.ir.claim` capability and effective execution appointment.
The replacement remains a distinct eligible Site Engineer in the same
Consultant appointment. The existing append-only reassignment history,
transactional audit/outbox, original inspection deadline, immutable breach
identity, and fresh four-hour response window remain unchanged. API and queue
regression source covers Site Engineer denial and Resident Engineer success;
bulk verification and Owner acceptance remain open.
