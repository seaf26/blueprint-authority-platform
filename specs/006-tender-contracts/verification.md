# Tender contract verification and integration handoff

## Candidate status

Proposed engineering contract candidate only; it is not accepted, Done, live, or evidence of production enforcement. Business decisions cited below are confirmed source rules. Endpoint names, schema IDs, fixture IDs, event binding, and examples are proposed engineering definitions.

## Exact checks run

| Command | Result |
| --- | --- |
| `node --test scripts/validate-tender.test.mjs` | 7/7 Tender semantic tests passed. |
| `node scripts/validate-tender.mjs` | Passed. |
| `node ./node_modules/@redocly/cli/bin/cli.js lint openapi/phases/tender.yaml` | Passed. |
| `node ./node_modules/@redocly/cli/bin/cli.js bundle openapi/phases/tender.yaml --output /tmp/tender-contract-bundle.yaml` | Passed. |
| `npm test` | Existing master suite passed: 64/64. |
| `npm run validate` | Existing foundation/API/workflow validation passed. |
| `git diff --check` | Passed. |

The local execution host exposed Node `v20.20.2`, not the requested Node 22 toolchain; Redocly emitted its Node 20 deprecation notice but all listed checks completed. Fresh verification should repeat under Node 22.

## Source criterion → candidate evidence → future implementation gate

| Source | Candidate contract evidence | Existing task/gate |
| --- | --- | --- |
| BA-D14 AC1–4; BA-T01–T02 AC1–4; DEC-13/16 | `TenderPackage`, five distinct current `designFreezes`; `TN-PUBLISH-ALLOWED` and mutation tests prove four/duplicate/mismatched/stale denial and pinned evidence | T-01, G1 |
| BA-T03–T05 AC1–4 | registration/qualification references and idempotent retry fixture; package/company-specific guard | T-02, G0B |
| BA-T06–T08 AC1–4 | proposed redacted read model, evidence refs, acknowledgement guard; addendum/version fields are supplied facts | T-03, G0B |
| BA-T09–T10 AC1–4; BA-T17 AC3–4 | `SealedBidCommand`, strictly-before deadline guard, no-financial event/read vocabulary and privacy mutation test | T-04, PL-09, G0B |
| BA-T11–T12 AC1–4; DEC-03 | configured scheduled opening, threshold/current appointed attendees; minutes signature prerequisite test | T-05, G2 |
| BA-T13–T15 AC1–4; BA-C03 AC5 | supplied final comparison/committee decision; recommendation and CEO self-approval denial | T-06, G2 |
| BA-T16 AC1–4; BA-SUB04 AC2 | exact company/actor/version/deadline LOA acceptance and no-contract/no-site effects | T-06, PL-13, G2 |

## Cross-phase interfaces

Consumes: Design `design.package` frozen BusinessVersionRefs; shared workflow common `$defs`; event envelope v2; current scoped grants/appointments/entitlement facts; immutable evidence refs. No foreign record is owned or changed here.

Produces: source-specific `tender.*` records; closed specialisation of the existing `workflow.transition.committed` v2 event only; proposed Contracts handoff is accepted LOA evidence including award/company/section/value-currency/package/addenda/acceptance evidence. The v2 closed payload has no place for those expanded LOA fields: serial integration must retain them in the source record/evidence references or approve a shared-envelope alternative before production implementation. This slice does not alter v2.

## Integrator interface

Import `validateTenderContracts` from `contracts/scripts/validate-tender.mjs`; invoke `validateTenderContracts({ overrideFixture?: object })`, which returns an error array. CLI: `node contracts/scripts/validate-tender.mjs`, with nonzero exit on failure. Focused test: `node --test contracts/scripts/validate-tender.test.mjs`. Fixture: `FX-TENDER-001`; schemas: `https://blueprint-authority.local/contracts/tender/v1` and `https://blueprint-authority.local/contracts/tender-fixture/v1`; event envelope: `https://blueprint-authority.local/contracts/event-envelope/v2`.

## Coverage limits and quarantined work

The fixture proves deterministic contract decisions, not HTTP middleware, storage isolation/encryption, actual signing, SQL transactions/outbox, email delivery, real-time revocation, appointment correctness, arithmetic/ranking, or legal effect. It deliberately quarantines invitation lifecycle, replacement/withdrawal, post-submission addenda, deadline equality/extensions, cancellation/re-tender, technical visibility before opening, universal quorum, exceptional requalification, pricing/rounding, expired paid/free overlaps, and production cryptography/signature protocols. These need source decisions and implementation-specific checks.

Fixture counts: 1 package, 5 freezes, 7 grants, 1 qualification, 1 acknowledgement, 1 evidence reference, 1 v2 event, 1 completed command, 11 transitions, and 7 focused tests.
