# PL-01 payments and closeout verification handoff

## Brief and boundary

Task PL-01, phase ownership only, branch `codex/pl-01-payments-closeout-contracts`, shared base `72a7f2710337aacad6da0530deb4e76c82d3b1a8`. Initial submitted candidate was `fc49d1ec293f90cfc655c3df73bc5d32b5f3543b`. This review changes only the payments/closeout schemas, fixture, standalone OpenAPI, validator/tests and this spec folder. It is a synthetic contract candidate for local cumulative integration, not an accepted runtime or story completion. Seaf reviews the exact integrated revision later.

Source authority: `01_Requirements/Blueprint_Authority_User_Stories.md` BA-F01–F16 and BA-PEN08; `DECISIONS_AND_OPEN_QUESTIONS.md` DEC-05/08/10/11/15/21; `04_Implementation/Blueprint_Authority_Implementation_Tasks.md` F-01–F-07, P-07, G4–G6. The matrix below names every individual criterion in the assigned range. `M` means an executable synthetic source/action assertion exists, `P` means only the stated part is asserted, and `U` means no executable assertion. None means live implementation.

## Exact criterion to assertion map

| Criterion | Assertion or missing part | Coverage | Task/gate |
| --- | --- | --- | --- |
| BA-F01 AC1 | `PC-IPC-A-COMMITTED`, `PC-IPC-B-WARNING-COMMITTED`, `PC-IPC-DEPENDENT-A-COMMITTED` bind exact Site decision and accepted-quantity refs, work item, unit and original linked evidence; period/rate/value line is absent. | P | F-01/G4 |
| BA-F01 AC2 | `PC-IPC-GRADE-C-DENIED`, `PC-IPC-GRADE-CD-DENIED`, `PC-IPC-RIVAL-CONTRACT-DENIED` reject C/D and rival contract/company; safe user explanation is not tested. | P | F-01/G4 |
| BA-F01 AC3 | Every B condition retains description, responsible company and open status in the synthetic claim and required public submission/read fields; no rendered line-view assertion. | P | F-01/G4 |
| BA-F01 AC4 | Draft abandonment and no premature amount status are not modeled. | U | F-01/G4 |
| BA-F02 AC1 | QS scenario reads locked submitted quantity/evidence; BOQ, measurements and prior certified line history are absent. | P | F-01/F-02/G4 |
| BA-F02 AC2 | `PC-IPC-UNSUPPORTED-EXCESS-DENIED` checks accepted minus consumed quantity; QS flag/explanation is absent. | P | F-01/G4 |
| BA-F02 AC3 | `PC-IPC-CONSUMED-QUANTITY-DENIED` rejects reuse from a Payments-owned consumed-quantity record bound to the accepted-quantity version. | M | F-01/G4 |
| BA-F02 AC4 | B warnings and structured conditions survive claim output and are required by the proposed IPC read shape; QS runtime propagation is absent. | P | F-01/G4 |
| BA-F03 AC1 | Gross/net preview with separate BOQ, VO, advance, retention and other deduction lines is absent. | U | F-01/G4 |
| BA-F03 AC2 | Adjustment base and cumulative comparison are absent. | U | F-01/G4 |
| BA-F03 AC3 | `PC-PAYMENT-PENDING-DISPUTED-COMMITTED` keeps disputed penalty excluded while verified payment proceeds; preview display is absent. | P | F-01/P-07/G4 |
| BA-F03 AC4 | `PC-VO-UNAPPROVED-DENIED` blocks missing approval; source-linked preview flag is absent. | P | F-01/F-04/G4 |
| BA-F04 AC1 | QS consumes a locked submitted source; creation of immutable line set, server receipt/time and status transition are absent. | P | F-01/G4 |
| BA-F04 AC2 | Pre-RE payment period display without due date is absent. | U | F-01/G4 |
| BA-F04 AC3 | `PC-RE-FIRST-COMMITTED` fixes clock origin; contract-period due-date calculation is absent. | P | F-02/G5 |
| BA-F04 AC4 | Return, preserved original version and linked corrected version are absent. | U | F-01/F-02/G4 |
| BA-F05 AC1 | `PC-QS-EXACT-COMMITTED` checks assigned QS and locked quantity; BOQ/measurement comparison and comments are absent. | P | F-02/G4 |
| BA-F05 AC2 | `PC-QS-REDUCED-WITH-REASON-COMMITTED` and `PC-QS-REDUCED-NO-REASON-DENIED` enforce written reason; persisted comments/positions are absent. | P | F-02/G4 |
| BA-F05 AC3 | `PC-QS-ABOVE-SUBMITTED-DENIED` rejects increase. | M | F-02/G4 |
| BA-F05 AC4 | QS event binds exact IPC, actor and action; no persisted status/timestamp read is modeled. | P | F-02/G4 |
| BA-F07 AC1 | `PC-RE-FIRST-COMMITTED` requires distinct assigned RE on exact QS source; return-to-QS comments are absent. | P | F-02/G5 |
| BA-F07 AC2 | First RE event sets original clock; identical retry preserves original result/event/time. | M | F-02/G5 |
| BA-F07 AC3 | Missing QS, changed QS/RE versions and a new stale RE command deny RE or Owner. | M | F-02/F-03/G5 |
| BA-F07 AC4 | Return/revision chain and repeated steps are absent. | U | F-02/G5 |
| BA-F08 AC1 | Owner action checks same QS/RE version; detailed claimed/certified/deductions/remaining display is absent. | P | F-03/G5 |
| BA-F08 AC2 | `PC-OWNER-INSTRUCTION-COMMITTED`, `PC-OWNER-FINANCE-INSTRUCTION-COMMITTED` derive unpaid instruction under CEO or named Finance capability; instruction amount/deductions persistence is absent. | P | F-03/G5 |
| BA-F08 AC3 | Owner dispute, written reason and RE routing are absent. | U | F-03/G5 |
| BA-F08 AC4 | Held penalty cannot enter Contractor deduction; unrelated verified payment proceeds; net calculation is absent. | P | F-03/P-07/G5 |
| BA-F09 AC1 | Supplied verified bank facts and exact immutable pin append a synthetic transfer event; real upload/verification is absent. | P | F-03/G5 |
| BA-F09 AC2 | `PC-PAYMENT-PARTIAL-COMMITTED` and `PC-PAYMENT-FULL-COMMITTED` derive 40 paid/60 due then 100 paid/0 due. | M | F-03/G5 |
| BA-F09 AC3 | Unverified, duplicate, wrong IPC, excess, nonpositive and missing pin fail closed without a committed payment event. | M | F-03/G5 |
| BA-F09 AC4 | `PC-RECEIPT-SEPARATE-COMMITTED` is separately dated and does not alter Paid status. | M | F-03/G5 |
| BA-F09 AC5 | Immutable transfer correction and linked formal adjustment are absent. | U | F-03/G5 |
| BA-F10 AC1 | Original RE clock origin exists; due date from contract period and authorised view are absent. | P | F-03/G5 |
| BA-F10 AC2 | Overdue balance/day projection and notification derivation are absent; only a closed proposed v2 notification schema exists. | U | F-03/G5 |
| BA-F10 AC3 | Per-transfer early/late history and remaining overdue balance are absent. | U | F-03/G5 |
| BA-F10 AC4 | Contract financing-charge review calculation is absent. | U | F-03/G5 |
| BA-F11 AC1 | VO proposal fields and raise action are absent. | U | F-04/G4 |
| BA-F11 AC2 | Supplied RE/Owner approval flags guard inclusion; their same-version decisions and pre-work timing are not modeled. | P | F-04/G4 |
| BA-F11 AC3 | `PC-VO-UNAPPROVED-DENIED` blocks missing Owner value approval. | M | F-04/G4 |
| BA-F11 AC4 | Accepted IR is required for claim; VO value/quantity once-only consumption is absent. | P | F-04/G4 |
| BA-F12 AC1 | Supplied remaining advance is read; external advance source and configured recovery formula/display are absent. | P | F-05/G4 |
| BA-F12 AC2 | `PC-ADVANCE-CAPPED-COMMITTED` derives min(requested 11, remaining 10) = 10. | M | F-05/G4 |
| BA-F12 AC3 | `PC-ADVANCE-FULLY-RECOVERED-COMMITTED` derives zero further recovery when remaining balance is zero. | M | F-05/G4 |
| BA-F12 AC4 | Linked authorised recovery adjustment is absent. | U | F-05/G4 |
| BA-F13 AC1 | Retention withholding and cumulative balance separate from advance are absent. | U | F-05/G4 |
| BA-F13 AC2 | `PC-RETENTION-FIRST-BEFORE-DLP-COMMITTED` requires same-version CEO countersignature and permits first portion before DLP end; configured portion amount/payment certificate are absent. | P | F-05/F-06/G6 |
| BA-F13 AC3 | Final portion is blocked for open DLP or required defect. | M | F-05/F-06/G6 |
| BA-F13 AC4 | Final release after DLP is allowed once; balance and payment reconciliation are absent. | P | F-05/G6 |
| BA-F14 AC1 | Reconciliation totals/formula and unresolved claims are not modeled; supplied amount due is downstream fact only. | U | F-07/G6 |
| BA-F14 AC2 | Disputed account, party evidence and resolution/revision links are absent. | U | F-07/G6 |
| BA-F14 AC3 | Same-version CEO and Contractor Director signatures required; Site Manager substitution denied. | M | F-07/G6 |
| BA-F14 AC4 | `PC-FINAL-AGREED-NOT-COMPLETE` derives Agreed; signed account lock/read is absent. | P | F-07/G6 |
| BA-F14 AC5 | `PC-FINAL-BALANCE-DUE-COMPLETE-DENIED` keeps 25 due Agreed until supplied verified settlement; adjustment source path is absent. | P | F-07/G6 |
| BA-F15 AC1 | Single IPC read shape exists; Owner portfolio aggregates and separated contract totals are absent. | U | F-07/G6 |
| BA-F15 AC2 | Source reconciliation detail across contract/IPC/VO/payment is absent. | U | F-07/G6 |
| BA-F15 AC3 | Contractor read isolation is described by scoped API, not exercised against a read fixture. | U | F-07/G6 |
| BA-F15 AC4 | Historical as-of/backdating policy is open; no historical read is proposed. | U | F-07/G6 |
| BA-F16 AC1 | Supplied RE/CEO same-version completion gates downstream release; issue/effective certificate fields and action are absent. | P | F-06/G6 |
| BA-F16 AC2 | Supplied DLP end is compared with server time; configured duration calculation is absent. | P | F-06/G6 |
| BA-F16 AC3 | Assigned defect/correction/closure evidence history is absent. | U | F-06/G6 |
| BA-F16 AC4 | `PC-FINAL-DLP-OPEN-DENIED`, `PC-FINAL-OPEN-DEFECT-DENIED` and retention cases block final transitions. | M | F-06/G6 |
| BA-PEN08 AC1 | `PC-PENALTY-PARTIAL-RESERVED` binds an approved Contractor charge to one IPC; skipped-period lookup, original calculation/rule source and QS concern are absent. | P | P-07/G4 |
| BA-PEN08 AC2 | Pending/disputed/Consultant charges are excluded; other verified payment proceeds. | M | P-07/G4/G5 |
| BA-PEN08 AC3 | Reserved stays through Partial and becomes Applied at full Paid; full ledger/cap reconciliation is absent. | P | P-07/G5 |
| BA-PEN08 AC4 | Synthetic Consultant fee adjustment links its approved source and stays outside Contractor deduction; fee-settlement command/ledger runtime is absent. | P | P-07/G5 |

## Contract and integration interface

Task ownership trace: F-01 supplies the claim/quantity source; F-02 QS and RE sequence; F-03 Owner, transfer, status and receipt; F-04 VO eligibility; F-05 advance/retention; F-06 completion/DLP; F-07 final account. P-07 consumes an already approved penalty source. P-01 signed rule, P-02 Consultant SLA, P-03 shop rejection, P-04 NCR deadline, P-05 milestone/EOT and P-06 dispute/Owner decision remain upstream source owners and are not implemented here. G4 claim/penalty calculation, G5 payment and G6 closeout are represented only by the matrix rows marked M/P, not as completed gates.

- Fixture `FX-PAYMENTS-CLOSEOUT-001`: 47 independent synthetic snapshots and 18 v2 committed transition events. `foreign.users`, projects, contracts, scoped home-company grants, effective Execution appointment, Site decision/accepted-quantity/IR source records, Payments-owned consumption, bank facts, completion and final signatures are supplied facts. Requested action lives in `scenario.input`; `scenario.expected` is checked as an assertion, never read as authority.
- Internal schema IDs: `https://blueprint-authority.local/contracts/payments-closeout/v1` and `https://blueprint-authority.local/contracts/payments-closeout-fixture/v1`. They reference workflow-common v1 and event-envelope v2. Existing event types and closed payload alternatives are unchanged. `PaymentsCloseoutTransitionEvent`, `PaymentsCloseoutNotificationEvent`, and `PaymentsCloseoutEvent` are phase-owned derived schemas; only transition events have scenario effects. Notification schema is shape-tested, not delivery-tested.
- Full internal `EvidenceRef` pins retain FileVersion ID, file ID, opaque object version ID, SHA-256, original scope and original owning business version. Site submission evidence keeps its original Contractor `shop-drawing` owner and Consultant `inspection-evidence` owner, linked through the Site GradeDecision and IR inspection-evidence record. IPC/bank pins keep their IPC owner. The evaluator checks the exact known pins, link membership and permitted project/contract relationship without re-parenting evidence to the IR or IPC.
- Proposed public OpenAPI: `contracts/openapi/phases/payments-closeout.yaml`, GET `/api/v1/contracts/{contractId}/payment-position` and the seven explicit POST commands below. Closed HTTP DTOs contain FileVersion IDs, exact business selectors and legitimate business inputs only. The future server must resolve selectors to full pins, check current authority and source state, and derive the retry fingerprint. Internal event v2 is not the public response shape. `ScopeRef.companyId` is a source scope attribute; grant home `companyId` comes from Identity. Event `attribution.organisationId` is audit metadata, not an authority predicate.
- `validatePaymentsCloseoutContracts` from `contracts/scripts/validate-payments-closeout.mjs` accepts `{ overrideFixture?: object }` as a shallow top-level replacement and returns string errors. Standalone CLI: `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node contracts/scripts/validate-payments-closeout.mjs`. The aggregate integration gate now runs this validator and already includes the payment OpenAPI document in aggregate API comparison.

### Public command parity

All command paths have `/api/v1/` prefix. Their path version ID, body `target`, and body `businessVersion` must identify the same current record; the server checks equality and concurrency. The public DTO cannot assert actor, grant, certification, payment state, full storage pin or retry fingerprint. QS reduction reason is conditionally required when `qsQuantity` is below the server-held submitted quantity.

| Normalized action | POST path | Closed request envelope | Synthetic action example and caller input |
| --- | --- | --- | --- |
| `ipc.submit` | `ipc-versions/{ipcVersionId}/commands/submit` | `IpcSubmissionEnvelope` | `PC-IPC-A-COMMITTED`: `irVersion`, `operativeDecisionRef`, `acceptedQuantityRef`, `workItemRef`, `unit`, `claimedQuantity`, drawing and inspection FileVersion IDs. |
| `ipc.qs-certify` | `ipc-versions/{ipcVersionId}/commands/qs-certify` | `QsCertificationEnvelope` | `PC-QS-REDUCED-WITH-REASON-COMMITTED`: `qsQuantity`, `reductionReason`. |
| `ipc.re-certify` | `ipc-versions/{ipcVersionId}/commands/re-certify` | `ReCertificationEnvelope` | `PC-RE-FIRST-COMMITTED`: exact current IPC selector. |
| `ipc.owner-approve` | `ipc-versions/{ipcVersionId}/commands/owner-approve` | `OwnerApprovalEnvelope` | `PC-OWNER-INSTRUCTION-COMMITTED`: exact current IPC selector. |
| `ipc.payment-record` | `ipc-versions/{ipcVersionId}/commands/record-verified-payment` | `VerifiedPaymentEnvelope` | `PC-PAYMENT-PARTIAL-COMMITTED`: `verifiedTransferId`, bank evidence FileVersion ID. |
| `ipc.receipt-confirm` | `ipc-versions/{ipcVersionId}/commands/confirm-receipt` | `ReceiptConfirmationEnvelope` | `PC-RECEIPT-SEPARATE-COMMITTED`: `verifiedPaymentEventId`; separate dated acknowledgement. |
| `final-account.agree` | `final-account-versions/{finalAccountVersionId}/commands/agree` | `FinalAgreementEnvelope` | `PC-FINAL-AGREED-NOT-COMPLETE`: exact final-account version; due balance remains separate. |

The standalone parity test bundles OpenAPI, validates fixture-derived public projections and examples against all seven envelopes, and rejects mismatched actions, caller authority/state, fingerprints, full internal pins and irrelevant action fields. The submission response and IPC read must carry structured Site Grade B conditions and warnings. IR, operative decision, accepted quantity and receipt event selectors are checked against supplied source facts by the internal validator. This proves contract expressibility and shape closure, not a running route implementation.

### Site producer handoff

Read-only producer reference: Site commit `c32b7b46e52abe5ebf2c90e8334427c199c95f6b`, `contracts/schemas/site-contracts.schema.json`, `contracts/fixtures/site.fixture.json`, `contracts/scripts/validate-site.mjs`. Site publishes `result.operativeDecisionRef` and `result.acceptedQuantityRef`; the Payments source fixture retains that `result` object. The selected immutable GradeDecision must point back to the same IR, drawing and accepted quantity; the AcceptedQuantity must point back to the same decision and IR, contract and work item. The IR scope, contract and drawing must match those links. The claim unit must equal the AcceptedQuantity unit. A/B are payable candidates; C/D cannot provide accepted quantity. The consumer retains every B condition (`description`, `responsibleCompanyId`, `status`) and all original drawing and inspection evidence pins. A rejected mismatch cannot fall through to a different decision, quantity, IR, work item, unit or evidence set.

The Site source quantities are A 10 m³, B 12 m³ and released dependent A 3 m³. The Payments synthetic snapshots mirror those values; the IDs in this fixture are independent synthetic IDs, so serial integration must use the producer's actual exact IDs and versions. `sources.consumption` is a separate Payments-owned authoritative record keyed by `acceptedQuantityRef`; absence or stale binding denies submission. The server resolves all full Site source facts and evidence from the public selectors. Contract payment period is explicit supplied contract configuration; rates and monetary formulas are outside this slice and cannot be inferred from Site quantity.

## Deliberately unresolved or outside this slice

Quantity reservation/release/correction chains; post-RE return clock; penalty dispute after reservation or partial settlement; zero/negative net IPC policy; bank verification method, duplicate-reference scope and adjustment authority; contract rate/rounding/calendar defaults; final reconciliation formula and as-of/backdating; actual completion readiness and signature legal effect. Pending appointment/departure lifecycle and provider/commercial choices remain unresolved. Supplied verified bank/signature facts prove downstream shapes only. No provider, payroll, inventory, general ledger, payment, deployment, server or legal conclusion is created.

## Verification checkpoint

Executed with `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node` (v22.23.2) in this worktree:

| Command | Result |
| --- | --- |
| `node --test contracts/scripts/validate-payments-closeout.test.mjs` | 21 passed, 0 failed, including Site handoff and seven-action public parity. |
| `node contracts/scripts/validate-payments-closeout.mjs` | Passed. |
| `node --test contracts/scripts/validate-contracts.test.mjs` | Accepted master baseline 64 passed, 0 failed. |
| `node contracts/scripts/validate-contracts.mjs` | Passed. |
| `node ./contracts/node_modules/@redocly/cli/bin/cli.js lint contracts/openapi/phases/payments-closeout.yaml` | Valid, no warning. |
| `node ./contracts/node_modules/@redocly/cli/bin/cli.js bundle contracts/openapi/phases/payments-closeout.yaml --ext json --output /tmp/pl01-site-handoff.bundle.json` | Bundle created. |
| `node ./contracts/node_modules/@redocly/cli/bin/cli.js lint contracts/openapi/v1.yaml` | Valid, existing health-route 4xx warning only. |
| Ajv Draft 2020-12 comparison of read-only Site fixture records against Payments' handoff schemas | All 6 GradeDecisions, 3 AcceptedQuantities, 6 inspection-evidence links and 6 decision results accepted. |
| Bundled JSON OpenAPI validated with Ajv Draft 2020-12 in the focused Node test | Seven fixture-derived command examples and a conditional Site submission result accepted; wrong action, forbidden public projections and missing condition fields rejected. |
| `git diff --check` | Exit 0. |

The aggregate validator registration was completed in the local serial integration checkpoint below; this phase still has no live Payments HTTP/runtime implementation. No payment API runtime or financial behavior is proven by the synthetic contract checks.

## Serial integration checkpoint — 2026-10-27 (local, review pending)

- Registered the Payments/closeout contract validator in `validate-phase-integration.mjs`; the existing aggregate OpenAPI comparison already includes `payments-closeout.yaml`.
- Added a regression proving malformed Payments fixture data fails the aggregate gate. The test failed before registration and passed after it.
- Verification: `node --test contracts/scripts/validate-phase-integration.test.mjs contracts/scripts/validate-payments-closeout.test.mjs` passed (31/31); `node contracts/scripts/validate-phase-integration.mjs` passed; `git diff --check` passed.
- Synthetic fixtures and validator only; runtime IPC endpoints, quantity reservation timing and financial behavior remain unimplemented or unresolved. No story marked Done; no push, merge, deploy or real payment.
