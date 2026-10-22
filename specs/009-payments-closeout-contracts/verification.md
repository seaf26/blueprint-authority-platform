# Verification and integration handoff

## Candidate boundary

These wire names, schemas, fixture records and endpoint shapes are **proposed
engineering contracts**. Confirmed business decisions are only the linked
BA-F/BA-PEN criteria and DEC-05/08/10/11/15/21. The fixture supplies synthetic,
authoritative current grant/scope/version/evidence facts; callers never supply
role, grant, source status or outcome authority.

## Criterion trace

| Source / implementation gate | Schema/fixture/assertion | Coverage limit |
| --- | --- | --- |
| BA-F01–F05; G4; F-01 | `IpcRead`, `PaymentCloseoutCommand`; A/B, C/D, rival, unsupported/consumed and QS-above scenarios | No live IR/BOQ, measurement or immutable storage service. |
| BA-F07–F10; DEC-08/15/21; G5; F-02/F-03 | RE exact-version/grant/retry, Owner version, verified 40+60, wrong/unverified/duplicate/excess payment scenarios | No due-calendar, notification delivery, bank verification or bank transfer. |
| BA-F11–F13; F-04/F-05 | VO approval/evidence and advance cap scenarios; retention once-only and completion/DLP/defect blockers | Rates, caps, rounding, release/correction chain and adjustment authority remain unselected. |
| BA-F14/F16; DEC-10; G6; F-06/F-07 | countersignature, DLP/defect, Site Manager denial and same-version Agreed-not-Complete scenarios | Finance/QS reconciliation formula, as-of/backdating and signature legal effect remain open. |
| BA-PEN08; DEC-11; P-07 | Contractor reserve vs Consultant exclusion and partial-payment reservation scenarios | Penalty detection/dispute lifecycle, settlement race handling and consultant ledger runtime are separate owners. |
| Event v2 handoff | `PaymentsCloseoutTransitionEvent`; producer/source/transition/scope/evidence mutation assertions | Only existing v2 transition form is specialized. No new event type/kind or payload field is created. |

## Commands actually run

All were run with `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node`:

1. `node --test contracts/scripts/validate-payments-closeout.test.mjs` — 8 passed, 0 failed.
2. `node contracts/scripts/validate-payments-closeout.mjs` — passed.
3. `node --test contracts/scripts/validate-contracts.test.mjs` — accepted baseline 64 passed, 0 failed.
4. `node contracts/scripts/validate-contracts.mjs` — passed.
5. `node ./contracts/node_modules/@redocly/cli/bin/cli.js lint contracts/openapi/phases/payments-closeout.yaml` — valid.
6. `node ./contracts/node_modules/@redocly/cli/bin/cli.js bundle contracts/openapi/phases/payments-closeout.yaml --output /tmp/payments-closeout.openapi.bundle.yaml` — bundle created.
7. `git diff --check` — exit 0.

## Integrator interface

Register/import `validatePaymentsCloseoutContracts` from
`contracts/scripts/validate-payments-closeout.mjs`. Its optional argument is
`{ overrideFixture?: object }`, a shallow top-level fixture merge; it returns a
string error array. Standalone CLI:

`/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node contracts/scripts/validate-payments-closeout.mjs`

The integrator owns registration in aggregate validators/OpenAPI and any
cross-phase fixture composition. It must preserve the stable IDs
`https://blueprint-authority.local/contracts/payments-closeout/v1` and
`https://blueprint-authority.local/contracts/payments-closeout-fixture/v1`.

## Uncovered / quarantined

Quantity reservation/release/correction chains; post-RE return-clock behavior;
penalty dispute after reservation or partial settlement; zero/negative net IPC;
bank verification/ref duplicate scope/adjustment authority; rounding/calendar/
rate defaults; final reconciliation/as-of/backdating and completion-readiness
policy. No live provider, payroll, inventory, general ledger, payment,
signature validation, legal conclusion, server, or listener was created.
