# Design contract verification

## Traceability

| Source criteria | Contract/fixture assertion | Implementation gate |
| --- | --- | --- |
| BA-D02–D03 AC1–4 | `DesignAggregate`, exact `DrawingRevisionRef`; active exact scope/action grant check | D-01, D-02 |
| BA-D04–D06 AC1–5 | `DesignCommand`, issued/transmittal event alternative and immutable read references | D-03 |
| BA-D07–D09 AC1–4 | comment command names, assigned-reviewer close guard, no disclosure/mutation denial effects | D-04 |
| BA-D10–D11 AC1–4 | `hasBlockingMajor`, exact reviewer/CEO assignment, distinct CEO command | D-05 |
| BA-D13–D14 AC1–4, DEC-16 | authoritative five-discipline `disciplineRegister`, `allFiveFrozen`, immutable-membership assertion | D-05, G1; G2 consumes the produced exact freeze/revision refs |
| BA-D16 AC1–4 | explicit scoped export command/no-source-mutation assertion | D-06 |
| BA-D17–D18 AC1–4, DEC-17 | concept-gate case and supplied grant/assignment boundary | D-01 |
| BA-D19 AC2–5, DEC-25 | exact revision read model and revoked-grant no-private-viewer effect | D-07, PL-15 |

`contracts/schemas/design-contracts.schema.json` IDs: `https://blueprint-authority.local/contracts/design/v1`; fixture ID: `https://blueprint-authority.local/contracts/design-fixture/v1`; events remain shared `https://blueprint-authority.local/contracts/event-envelope/v2` restricted to producer `design` and existing payload alternatives. No new event types or v2 fields were added.

## Commands observed

On Node `v22.23.2`: `node contracts/scripts/validate-design.mjs` passed; `node --test contracts/scripts/validate-design.test.mjs` passed (8/8); standalone Redocly lint/bundle passed; `node --test contracts/scripts/validate-contracts.test.mjs` passed (64/64); `node contracts/scripts/validate-contracts.mjs` passed; `npm run lint:openapi --prefix contracts` passed with the inherited health route missing-4xx warning; and `git diff --check` passed.

The fixture contains 1 drawing aggregate, 7 grants, 3 assignments, 5 authoritative discipline-register entries, 2 comments, 3 events, 1 completed command, and 12 transitions. Cases include Major-vs-Minor sign-off, grant/action/scope/assignment/stale-version denial, exact and conflicting retry, five-discipline readiness, event specialization privacy/schema rejection, revoked viewing, concept-enabled/disabled behavior, and explicit unevaluated evidence.

## Limits and handoff

No live API/runtime transaction, persistence, notification delivery, storage/Autodesk, appointment policy, multi-reviewer aggregation, SLA setting, legal/commercial/calculation choice, signature, postpublication-unfreeze, or final readiness publication recheck is implemented. These candidates require fresh verification then serial registration; they do not accept D-01–D-07 or G1/G2. Contracts must consume the Design-produced approved exact revision, Major-closure and approval-actor references. Tender must recheck all-five freeze at publication commit.
