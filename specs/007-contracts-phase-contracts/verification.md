# Verification and integration handoff

## Candidate status

This is a proposed engineering contract candidate, not an accepted business
implementation. It remains pending fresh verification and Seaf review. No HTTP
runtime, listener, provider, appointment lifecycle, or real data was started.

## Actual checks

Executed with Node `v22.20.0` from the installed local runtime:

- `node --test contracts/scripts/validate-contracts-phase.test.mjs` — 9/9
  focused checks passed.
- `node contracts/scripts/validate-contracts-phase.mjs` — candidate fixture
  validated.
- `npm test` in `contracts/` — existing 64/64 master regression checks passed.
- `npm run validate` in `contracts/` — existing master fixture validator passed.
- `node ./node_modules/@redocly/cli/bin/cli.js lint
  openapi/phases/contracts-phase.yaml` in `contracts/` — valid with no
  warnings.
- `node ./node_modules/@redocly/cli/bin/cli.js bundle
  openapi/phases/contracts-phase.yaml --dereferenced --output
  /tmp/contracts-phase-v22.bundle.json --ext json` — bundle created and parsed
  as JSON.

## Trace matrix

| Source / gate | Candidate evidence |
| --- | --- |
| BA-M01.1–4; G2 | `ContractAggregate.acceptedLoa/tender/addenda/awardedScope`; exact accepted-LOA derivation and immutable-version evidence checks; `CP-LOA-DRAFT`. |
| BA-M02.1–4 | same-version Owner CEO and awarded Contractor Director identity/role/company checks; `CP-SAME-VERSION-SIGNATURES`, wrong-company and stale-version tests. |
| BA-M03.1–4; BA-M05.1–3 | supplied independent execution grant and assigned reviewer facts; combined self-design approval is denied. |
| BA-M04.1–4; BA-M06.1–4; BA-M13–14 | contract-local submitter configuration; warned unapproved-design submission cannot imply approval/field use; exact design reference, open-Major and revoked/cross-scope guards. |
| BA-M08–10 | supplied programme state; mismatch only commits with a reasoned current RE override. No EOT is inferred. |
| BA-M11–12; G3; DEC-20 | exact Owner PM/Contractor Site Manager/RE handover version plus Active contract unlocks only that contract despite `PendingApproval` programme; adjacent contract stays denied. |
| DEC-24–26; P-03/P-05 boundary | current grant override and closed event binding; identical retry returns historical identity, conflicting retry emits nothing. Penalty/EOT facts are references only. |

## Contracts and fixtures

- Owned aggregate/schema ID: `https://blueprint-authority.local/contracts/contracts-phase/v1`.
- Fixture schema ID: `https://blueprint-authority.local/contracts/contracts-phase-fixture/v1`.
- Events: existing `https://blueprint-authority.local/contracts/event-envelope/v2`
  specialized only as `ContractTransitionCommittedEvent`; producer is
  `contracts-phase@1.0.0`, and only `workflow.transition.committed` is used.
- Fixture has 12 transitions and 5 committed event samples. It derives outcomes
  from supplied current facts; expected results never drive derivation.

## Serial integration requirements

Register the phase only after its fresh verifier reviews it. Import
`validateContractsPhase` from
`contracts/scripts/validate-contracts-phase.mjs`; invoke
`node contracts/scripts/validate-contracts-phase.mjs` at repository root.
Register `contracts/openapi/phases/contracts-phase.yaml` in the aggregate API
only after reconciling its explicitly proposed snake_case wire surface with the
aggregate convention. Do not alter shared event v2: it has no payload slot for
additional contract facts. Any required new event payload must be separately
designed and owned by the serial integrator.

## Deliberate limits

The candidate does not decide commercial values/rates/periods, legal signature
method, amendments/suspension/termination, downstream invalidation, calendar
rules, rejection correction details, actual penalty calculations, EOT
calculation/reversal, or a live appointment/departure lifecycle. Foreign Tender,
Design and Controlled Evidence facts remain references supplied by their owners.
