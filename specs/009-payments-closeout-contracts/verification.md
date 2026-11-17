# PL-01 payments and closeout verification handoff

## Brief and boundary

Task PL-01, phase ownership only, branch `codex/pl-01-payments-closeout-contracts`, shared base `72a7f2710337aacad6da0530deb4e76c82d3b1a8`. Initial submitted candidate was `fc49d1ec293f90cfc655c3df73bc5d32b5f3543b`. This review changes only the payments/closeout schemas, fixture, standalone OpenAPI, validator/tests and this spec folder. It is a synthetic contract candidate for local cumulative integration, not an accepted runtime or story completion. Seaf reviews the exact integrated revision later.

Source authority: `01_Requirements/Blueprint_Authority_User_Stories.md` BA-F01–F16 and BA-PEN08; `DECISIONS_AND_OPEN_QUESTIONS.md` DEC-05/08/10/11/15/21; `04_Implementation/Blueprint_Authority_Implementation_Tasks.md` F-01–F-07, P-07, G4–G6. The matrix below names every individual criterion in the assigned range. `M` means an executable synthetic source/action assertion exists, `P` means only the stated part is asserted, and `U` means no executable assertion. None means live implementation.

## Exact criterion to assertion map

| Criterion | Assertion or missing part | Coverage | Task/gate |
| --- | --- | --- | --- |
| BA-F01 AC1 | `PC-IPC-A-COMMITTED`, `PC-IPC-B-WARNING-COMMITTED`, `PC-IPC-DEPENDENT-A-COMMITTED` bind exact Site decision and accepted-quantity refs, work item, unit and original linked evidence; period/rate/value line is absent. | P | F-01/G4 |
| BA-F01 AC2 | `PC-IPC-GRADE-C-DENIED`, `PC-IPC-GRADE-CD-DENIED`, `PC-IPC-RIVAL-CONTRACT-DENIED` reject C/D and rival contract/company. A correctly scoped Grade C/D source now returns `SITE_GRADE_NOT_CLAIMABLE`; Contractor EN/AR copy explains correction/reinspection for C and NCR completion for D. Stale/foreign source scopes retain a generic conflict. Rival-company explanation remains generic. API, adapter, route, localization and UI regression sources are added but unexecuted. | P | F-01/G4 |
| BA-F01 AC3 | Every B condition retains description, responsible company ID and open status in the synthetic claim and public submission/read fields. Contractor, QS, RE and Owner payment views now display all three fields in EN/AR; source assertions are added but unexecuted. | P | F-01/G4 |
| BA-F01 AC4 | Contractor source now supports private Contract-scoped versioned quantity drafts, resume by work item, explicit save/discard, and a before-unload warning until the save is confirmed. Submission carries the exact draft ID/version; the API compares immutable saved lines with claim lines and marks the draft submitted atomically with claim creation. Draft data contains no rates, amounts, bank evidence, or payment state and does not reserve quantity or enter review queues. API/web regression sources are added but unexecuted; authorization, MySQL lifecycle, conflict, and browser verification remain pending. | P | F-01/G4 |
| BA-F02 AC1 | QS scenario reads locked submitted quantity/evidence. The current QS queue projects the exact signed Contract work-item baseline and sums only prior exact-source per-line QS certifications from the same Contract/project when their decision timestamp precedes the current submission; legacy claim-total decisions without exact per-line provenance are not inferred. The EN/AR queue labels that total as historical QS decisions and explicitly says it is not RE/Owner approval or payment. QS may separately record measured quantity; the submitted/measured/variance display remains informational and does not derive progress, entitlement, rate, or money. API, parser, contract, UI, and regression sources are added but unexecuted; source/evidence quality and full acceptance remain pending. | P | F-01/F-02/G4 |
| BA-F02 AC2 | Contractor submit/draft paths now reject a repeated exact accepted-quantity source within one line set. The QS queue projects the maximum quantity supported after subtracting other submitted claims on the exact accepted-quantity version and shows an EN/AR warning for any already-submitted excess; QS certification recalculates that ceiling in the transaction and rejects a higher per-source total. Regression sources cover a prior claim producing a 5.000000000 ceiling for a 9.000000000 submission, a 3.500000000 prior QS line decision, server denial above the ceiling, and duplicate source submission. Source changes remain unexecuted; transaction, concurrency, and browser acceptance remain pending. | P | F-01/G4 |
| BA-F02 AC3 | `PC-IPC-CONSUMED-QUANTITY-DENIED` rejects reuse from a Payments-owned consumed-quantity record bound to the accepted-quantity version. | M | F-01/G4 |
| BA-F02 AC4 | B warnings and structured conditions survive claim output and the QS/RE/Owner queue projections; review UI displays the condition, responsible company ID and non-blocking state in EN/AR. Source assertions are added but unexecuted. | P | F-01/G4 |
| BA-F03 AC1 | Gross/net preview with separate BOQ, VO, advance, retention and other deduction lines is absent. The Owner queue now shows each exact current QS line decision (certified quantity, optional measured quantity, and reduction reason); records without a line decision explicitly project null. This remains quantity review only and does not satisfy monetary preview. Regression sources are added but unexecuted; see [spec 231](../231-owner-ipc-line-assessment-preview/spec.md). | P | F-01/G4 |
| BA-F03 AC2 | Adjustment base and cumulative comparison are absent. | U | F-01/G4 |
| BA-F03 AC3 | `PC-PAYMENT-PENDING-DISPUTED-COMMITTED` keeps disputed penalty excluded while verified payment proceeds; preview display is absent. | P | F-01/P-07/G4 |
| BA-F03 AC4 | `PC-VO-UNAPPROVED-DENIED` blocks missing approval; source-linked preview flag is absent. | P | F-01/F-04/G4 |
| Owner IPC duty separation | A focused regression source records the authorized Owner account as the exact QS or RE decision actor, then requires the pending Owner queue to omit the claim and the Owner instruction command to be denied without instruction/command/audit/outbox writes. This covers the existing runtime guard only; source is unexecuted. | P | F-03/G5 |
| BA-F04 AC1 | `CertifyIpcQuantity` consumes the exact current submitted claim under lock and persists immutable per-line certification decisions, server time, command receipt, audit/outbox records, and the claim's QS-certified state transition. Feature regression sources cover exact source/version, line allocations, retry and transactional effects; execution remains deferred. This source checkpoint does not add due-date or payment effects. | P | F-01/G4 |
| BA-F04 AC2 | The bilingual RE queue now explicitly states that current Contract payment-period terms are not configured and that no due date or payment amount is calculated or shown. An actual configured period value and payment-period source remain absent, so this criterion is still partial. Regression source added; execution remains deferred to the agreed bulk pass. | P | F-01/G4 |
| BA-F04 AC3 | `PC-RE-FIRST-COMMITTED` fixes clock origin; contract-period due-date calculation is absent. | P | F-02/G5 |
| BA-F04 AC4 | `ReturnIpcToQuantitySurveyor` stores immutable RE comments and exact QS/claim-version links; Contractor submission creates one linked child claim with a higher business version while preserving the original. Contractor history, QS parent context, and the prepare-correction action are present. `CertifyIpcQuantityTest::test_re_can_return_to_qs_with_immutable_comments_then_contractor_submits_a_linked_revision_for_review_again` covers the full return → corrected version → QS → RE lifecycle, duplicate correction denial, and history links. Source exists; execution and broader bilingual browser acceptance remain pending. | P | F-01/F-02/G4 |
| BA-F05 AC1 | `PC-QS-EXACT-COMMITTED` checks assigned QS and locked quantity; the queue presents the exact current signed Contract item baseline and allows a separate per-line measured quantity, with a visible comparison to the Contractor submission. The value does not automatically set certified quantity. Regression sources are unexecuted. | P | F-02/G4 |
| BA-F05 AC2 | `PC-QS-REDUCED-WITH-REASON-COMMITTED` and `PC-QS-REDUCED-NO-REASON-DENIED` enforce written reason; immutable per-line quantity/reason positions are persisted and now projected in decision history. Regression sources remain unexecuted. | P | F-02/G4 |
| BA-F05 AC3 | `PC-QS-ABOVE-SUBMITTED-DENIED` rejects increase. | M | F-02/G4 |
| BA-F05 AC4 | QS event binds the exact IPC, actor and action; a Contract-scoped immutable QS decision history projection now reads persisted status, quantity, written reduction reason and timestamp with exact claim, Contract, project, line and accepted-Site source versions. Historical rows are not filtered by the current Contract version. Source regressions are added but unexecuted. | P | F-02/G4 |
| BA-F07 AC1 | `PC-RE-FIRST-COMMITTED` requires distinct assigned RE on exact QS source. The RE queue now presents the exact immutable per-line QS certified quantity, optional measurement and reduction reason before the decision; legacy absence remains null rather than inferred. `ReturnIpcToQuantitySurveyor` also requires a distinct RE on the exact QS decision, records nonblank comments and server time, and preserves the source version. Regression sources remain unexecuted; see [spec 232](../232-re-ipc-line-assessment-preview/spec.md). | P | F-02/G5 |
| BA-F07 AC2 | First RE event sets original clock; identical retry preserves original result/event/time. A Contract-scoped read-only history now projects the immutable result, exact claim/Contract/project/QS decision refs and recorded first server timestamp; payment-period and due-date settings remain unavailable. | M | F-02/F-04/G5 |
| BA-F07 AC3 | Missing QS, changed QS/RE versions and a new stale RE command deny RE or Owner. | M | F-02/F-03/G5 |
| BA-F07 AC4 | Feature regression source `CertifyIpcQuantityTest::test_re_can_return_to_qs_with_immutable_comments_then_contractor_submits_a_linked_revision_for_review_again` covers two successive RE return-to-QS decisions, linked Contractor revisions, QS recertification, and RE recertification, including history and queue projections. Source exists but remains unexecuted; authenticated role-browser acceptance remains pending. | P | F-02/G5; see `specs/216-payment-ipc-re-return-and-revision-history/spec.md` |
| BA-F08 AC1 | Owner action checks the same QS/RE version. The Owner queue now presents claim and certified quantities plus, for each exact accepted Site quantity version, total submitted consumption and remaining claimable quantity. Deductions remain absent because payment terms are unset. Regression sources are added but unexecuted. | P | F-03/G5 |
| BA-F08 AC2 | `PC-OWNER-INSTRUCTION-COMMITTED`, `PC-OWNER-FINANCE-INSTRUCTION-COMMITTED` derive unpaid instruction under CEO or named Finance capability; instruction amount/deductions persistence is absent. | P | F-03/G5 |
| BA-F08 AC3 | A scoped Owner command records a trimmed reason against exact IPC/QS/RE versions and routes an immutable record to the current RE queue. Only the same appointed RE account recorded on the exact certification may respond; another currently authorized RE is denied. The immutable response returns the claim to Owner review and the unresolved dispute blocks Owner instruction; it does not revise certified quantity. Regression sources cover whitespace-only reasons and alternate-RE denial but remain unexecuted. | P | F-03/G5; see `f-08-owner-ipc-dispute-review.md` |
| BA-F08 AC4 | Held penalty cannot enter Contractor deduction; unrelated verified payment proceeds; net calculation is absent. | P | F-03/P-07/G5 |
| Contractor IPC claim history | Current-stage summary exists. Exact immutable QS per-line submitted/certified/measured quantity and reduction reason are now projected for the awarded Contractor's own claim; aggregate-only legacy decisions remain unsplit. Regression sources are written but unexecuted. | P | F-01/F-02; see `specs/233-contractor-ipc-line-decision-history/spec.md` |
| BA-F09 AC1 | Supplied verified bank facts and exact immutable pin append a synthetic transfer event; real upload/verification is absent. | P | F-03/G5 |
| BA-F09 AC2 | `PC-PAYMENT-PARTIAL-COMMITTED` and `PC-PAYMENT-FULL-COMMITTED` derive 40 paid/60 due then 100 paid/0 due. F-04 history now projects only the corresponding Unpaid/PartiallyPaid/Paid status from the exact payable and installment ledger, without returning values; regression source added but unexecuted. | P | F-03/F-04/G5 |
| BA-F09 AC3 | Unverified, duplicate, wrong IPC, excess, nonpositive and missing pin fail closed without a committed payment event. | M | F-03/G5 |
| BA-F09 AC4 | `PC-RECEIPT-SEPARATE-COMMITTED` is separately dated and does not alter Paid status. | M | F-03/G5 |
| BA-F09 AC5 | Immutable transfer correction and linked formal adjustment are absent. | U | F-03/G5 |
| BA-F10 AC1 | Original RE clock origin exists; due date from contract period and authorised view are absent. | P | F-03/G5 |
| BA-F10 AC2 | Overdue balance/day projection and notification derivation are absent; only a closed proposed v2 notification schema exists. | U | F-03/G5 |
| BA-F10 AC3 | Per-transfer early/late history and remaining overdue balance are absent. | U | F-03/G5 |
| BA-F10 AC4 | Contract financing-charge review calculation is absent. | U | F-03/G5 |
| BA-F11 AC1 | A bounded API records proposal facts from the authorized Contractor Site Manager or appointed RE against the current Contract and exact existing Contract work item. Evidence IDs remain opaque proposer-supplied references, not verified file pins. Regression source added; unexecuted. | P | F-04/G4; `f-04-variation-order-lifecycle-boundary.md` |
| BA-F11 AC2 | Separate immutable RE scope and Owner CEO value decisions are bound to one exact proposal and Contract version. Both approvals project `approvals-recorded-work-start-unverified`; no trusted work-start source exists, so status cannot become Approved. Regression source added; unexecuted. | P | F-04/G4 |
| BA-F11 AC3 | IPC inclusion remains unavailable; existing IPC rejects a VO selector and consumes only accepted Site quantities. This slice introduces no payment eligibility or monetary result. Regression source added; unexecuted. | P | F-04/G4 |
| BA-F11 AC4 | No VO quantity/value IPC inclusion or once-only consumption exists. Awaiting an approved BOQ/rate/formula and explicit inclusion contract. | U | F-04/G4 |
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
| BA-F15 AC3 | Contractor history is scoped by awarded company, exact Contract/Project, current `contract.read`, and submitted state. A MySQL-backed feature regression now inserts a rival-company claim under the same Contract and asserts it is absent from the awarded Contractor's response, including absence of financial fields. Source added; execution remains pending. | P | F-07/G6 |
| BA-F15 AC4 | Historical as-of/backdating policy is open; no historical read is proposed. | U | F-07/G6 |
| BA-F16 AC1 | Supplied RE/CEO same-version completion gates downstream release; issue/effective certificate fields and action are absent. | P | F-06/G6 |
| BA-F16 AC2 | Supplied DLP end is compared with server time; configured duration calculation is absent. | P | F-06/G6 |
| BA-F16 AC3 | The Contract Completion projection supplies assigned defect, correction, closure-decision, timestamp, and exact evidence references. The bilingual Payments closeout panel reads that scoped projection and distinguishes populated, empty, and unavailable/mismatched-scope results; empty history does not imply release eligibility. A source regression covers these states and exact-file preview links. Runtime/API/MySQL and browser verification remain pending. | P | F-06/G6; `specs/333-payments-completion-defect-history/spec.md` |
| BA-F16 AC4 | `PC-FINAL-DLP-OPEN-DENIED`, `PC-FINAL-OPEN-DEFECT-DENIED` and retention cases block final transitions. | M | F-06/G6 |
| BA-PEN08 AC1 | `PC-PENALTY-PARTIAL-RESERVED` binds an approved Contractor charge to one IPC; skipped-period lookup, original calculation/rule source and QS concern are absent. | P | P-07/G4 |
| BA-PEN08 AC2 | Pending/disputed/Consultant charges are excluded; other verified payment proceeds. | M | P-07/G4/G5 |
| BA-PEN08 AC3 | Reserved stays through Partial and becomes Applied at full Paid; full ledger/cap reconciliation is absent. | P | P-07/G5 |
| BA-PEN08 AC4 | Synthetic Consultant fee adjustment links its approved source and stays outside Contractor deduction; fee-settlement command/ledger runtime is absent. | P | P-07/G5 |

## BA-F15 source and dependency reconciliation — 2026-11-11

The authoritative Notion story, `BA-F15 — See contract financial position` (source line 848; candidate task links F-07, W-06, Q-03), requires the Owner CEO's selected-project, selected-as-of-date portfolio to show per Contractor and per Contract: contract value; claimed, QS-certified, RE-certified, Owner-approved and cumulative verified-paid amounts; unpaid balance and Partially Paid/Paid state; retention; advance balance; approved variations; and payment deadlines. Portfolio detail must reconcile only to authorized Contract, IR-backed IPC, verified-payment and approved-VO sources. Contractor reporting must conceal other contractors' amounts and documents. Historical views must preserve paid amount, balance and status as of the selected date and link later adjustments without mutating source events.

The current runtime has no verified-payment event/effective-time ledger (BA-F09), due-date/financing history (BA-F10), approved VO lifecycle (BA-F11), advance balance/recovery history (BA-F12), retention ledger (BA-F13), or final-account adjustment/history source (BA-F14). The precise verified bank-evidence authority and historical adjustment policy are also unset. Therefore the summary, reconciliation and as-of projection cannot be truthfully computed yet. The Contractor IPC claim-history isolation path exists and now has a MySQL-backed rival-company fixture source (AC3 partial), but it is not a substitute for the complete financial position view. Do not synthesize totals from submitted quantities, instructions, drafts, or unapproved changes; implement the aggregate after its exact source ledgers and authorization contracts exist. No verification was run and BA-F15 remains open.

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

## Coding checkpoint — PAY-IPC-DASHBOARD-I18N-01 (2026-11-07)

- Localized the Contract Payments page and Contractor, QS, and RE panels in English and Arabic; added locale-specific metadata and QS/RE date formatting, and isolated mixed-direction units, quantities, identifiers, and source-authored Grade B conditions.
- Contractor claim submission now explicitly includes same-origin credentials, CSRF, and the command idempotency key. Routes, request fields, versions, retry identity, and non-payment boundaries remain intact.
- Regression sources are added/updated in `apps/web/scripts/payment-dashboard-localization.test.mjs`, `payment-qs-certification.test.mjs`, and `payment-re-certification.test.mjs`.
- **Commands run for verification: none.** No tests, lint, typecheck, build, browser walkthrough, validators, or diff checks were run in this coding phase. Bulk verification and authenticated browser acceptance remain deferred; payment task statuses remain open.

## Coding checkpoint — COMPANY-BILLING-DASHBOARD-I18N-01 (2026-11-07)

- Added `specs/140-company-billing-localization/spec.md` before implementation, including current contract/data sources, synthetic fixture location, required local Billing Admin identity conditions, acceptance criteria, and deferred decisions.
- Localized the existing read-only Company Billing view and metadata in English and Arabic, including access/error/empty states, interval forms, known statuses, UTC locale dates, and bidi-isolated API values. Existing authenticated subscription read and price/entitlement fields are unchanged; checkout and payment remain unavailable.
- Added `apps/web/scripts/company-billing-localization.test.mjs` as deferred regression source. The known adapter fixture is synthetic and lives in `apps/web/scripts/dashboard-data.test.mjs`; API authorization fixtures are generated by `ReadCompanySubscriptionTest.php`. No seeded local plan or confirmed browser Billing Admin account is established by this change.
- **Commands run for verification: none.** Tests, lint, typecheck, build, browser walkthrough, validators, and diff checks are deferred to the requested bulk verification stage. No task marked Done.

## Coding checkpoint — PAY-QS-HISTORY-01 (2026-11-09)

- Added a read-only, current `contract.read` scoped QS decision history API and English/Arabic Payments panel. The projection preserves exact stored claim/decision business versions, binds decisions to Contract/project, claim-line, and accepted Site quantity references, and retains older Contract versions. Actor identity and payment/commercial/provider fields are omitted.

## Coding checkpoint — QS contract-item source context (2026-11-09)

- The current appointed QS queue now includes each pending line's exact current Contract work-item snapshot when it is available and matches the active Contract, project, business version, and terms FileVersion. The preview includes item code, description, discipline, contracted quantity/unit when both exist and match, and the terms FileVersion ID; otherwise it explicitly returns an unavailable/null baseline or quantity. The EN/AR QS screen presents this beside the accepted Site quantity and Contractor submission.
- The historical decision read remains available to Owner/Contract parties under scoped `contract.read`, and is also available to the exact currently appointed QS under the existing Contract-scoped `payments.ipc.qs-certify` grant. No grant was added or widened; this allows that QS to consult their authorized line history from the pending queue.
- This source context does not compute cumulative progress, contracted-balance eligibility, price/rate, currency, or payment amount. Independent measurement and prior certified line history remain missing; signed BOQ rates remain sealed. No command behavior, authority, Contract table, or payment state changed.
- Added a synthetic API source regression for exact Contract/project/version/FileVersion binding and absence of monetary fields, plus web parser fixture coverage for strict baseline shape and localization presentation. Checks are deferred to the coordinated bulk pass; F-02 remains partial.

## Coding checkpoint — QS historical line decisions (2026-11-09)

- The existing Contract-scoped QS history now joins each immutable claim line to the exact immutable QS line-decision row for that decision, and projects its certified quantity and reduction reason. Legacy decisions without line-position records return null for those fields rather than inventing an allocation. The EN/AR history shows per-line certified quantities and reasons beside submitted/accepted source quantities.
- OpenAPI, BFF parser/types, API assertions, and web source fixtures are aligned. No payment state or QS command behavior changed. F-02/F-05 remain partial; independent measurement comparison and all verification are still outstanding.
- Historical line detail uses only the line decision tied to the exact returned QS decision ID and claim line ID. Legacy records with no immutable line allocation report null; the read does not infer a split from an aggregate quantity.
- History uses stable decided-time/decision-ID ordering with 100-decision pages (page 1 through 1,000,000) and next/previous metadata; the final allowed page cannot advertise or request a successor. Each page rechecks the same current Contract read scope. OpenAPI, aggregate operation, route inventory, API response, BFF parser/types, UI controls/copy, and regression sources carry the page contract, including populated 100+ decision coverage.
- No tests, lint, build, migrations, database commands, or validators were run; verification remains deferred to the owner-requested bulk pass. BA-F05 and parent Payments tasks remain open.

## Coding checkpoint — QS independent quantity capture (2026-11-10)

- Added an optional nullable measured quantity to each immutable QS line decision, preserving compatibility for existing requests that omit it. The field is separate from the certified quantity; recording or comparing it does not set certification, create monetary values, or change payment state.
- The bilingual QS queue displays submitted quantity, measured quantity, and signed variance. QS history returns and displays the exact stored measurement with the immutable line decision. The same command fingerprint includes the measurement so a changed retry cannot rewrite the decision.
- API controller, web BFF route/parser/types, OpenAPI, fixture, database migration, EN/AR copy, and regression sources were updated together. Regression checks, migrations, browser review, and all other verification remain deferred to the bulk pass; F-02/F-05 remain partial.

## P-03 source projection checkpoint — 2026-11-11

The source-only part of P-03 now has an Owner Administrator-scoped Penalties projection for third-and-later negative shop-drawing reviews. It reuses Site's exact immutable review series history, shows the linked active Tender rules FileVersion only when both exact Tender-version provenance and current private-preview access are present, and writes no event, amount, or deduction. The endpoint and bilingual Penalty candidates section are defined in [spec 230](../230-p03-shop-drawing-rejection-candidates/spec.md). This does not implement or verify a Pending Penalty event or the remaining P-03 acceptance criteria; all checks remain deferred to the coordinated bulk pass.

## Coding checkpoint — PAY-F04-VARIATION-ORDER-BOUNDARY-01 (2026-11-09)

- Inspected the live IPC submission boundary, the accepted-quantity and Contract-work-item source chain, the Payments/closeout candidate contract, and `PC-VO-UNAPPROVED-DENIED`. The supplied scenario proves only the negative missing-Owner-approval result; it does not provide a versioned proposal, RE/Owner decision provenance, pre-work timing, canonical BOQ-item identity, or a variation consumption source.
- Kept the runtime fail-closed. IPC submission remains restricted to accepted Site-quantity lines; a new feature regression records that an unmodelled `variationOrder` request is rejected before any claim, command receipt, audit, or outbox effect. Existing accepted-quantity consumption remains untouched.
- No variation route, persistence, migration, public OpenAPI/schema/fixture change, dashboard control, financial computation, terms amendment, approval, or payment behavior was introduced. The exact authoritative contract gate is recorded in `f-04-variation-order-lifecycle-boundary.md`; F-04 remains open.
- **Commands run for verification: none.** Tests, lint, typecheck, build, migrations, seeders, browser checks, validators, and other executable verification remain deferred to the requested bulk pass.

## Coding checkpoint — F-03 exact payment evidence preview (2026-11-11)

- Added an audited exact-FileVersion stream for approved-payable and payment-transfer evidence, guarded by current Owner/Finance/awarded-Contractor permissions and the exact IPC business version. Contractor transfer previews require the file to be pinned to a recorded installment; Owner Finance can preview exact transfer uploads before recording. Approved-payable files remain Owner-only.
- Added bounded same-origin EN/AR previews to the Owner approval queue, Finance installment form, and payment position. The Contractor never receives the payable evidence ID. No bank/provider behavior, financial rule, or payment state changed.
- API/Web regression sources, route inventory, phase/aggregate OpenAPI, and [spec 258](../../specs/258-payment-installment-evidence-preview/spec.md) describe the new behavior. No checks or browser walkthroughs were run. F-03 remains open pending bulk verification and independent review.

## Coding checkpoint — completion defect event timestamps (2026-11-13)

- Added locale-dictionary labels and locale-formatted UTC date/time display for defect reports (`reported_at`), corrections (`recorded_at`), and closure decisions (`decided_at`) in the English/Arabic completion workspace. Each timestamp remains tied to its existing event and uses `dir="auto"`; workflow and API semantics are unchanged.
- Exact files: `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/page.tsx`, `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/completion-copy.ts`, `apps/web/scripts/contract-completion-event-timestamps.test.mjs`, and `specs/009-payments-closeout-contracts/verification.md`.
- Added the focused regression source; checks are deferred to the requested batch verification. This checkpoint does not mark any parent task complete.

## Coding checkpoint — Payments Contract completion and defect history (2026-11-15)

- Added a read-only EN/AR completion, defects-liability, defect, correction, and closure history panel to the existing Contract Payments closeout workspace. It uses the existing authorized Contract Completion BFF/API projection and renders only when returned project and Contract scope exactly match the route.
- Reused the existing exact-file completion preview path/component. The UI distinguishes populated history, an empty defect list, and unavailable/mismatched scope. Empty history explicitly does not establish payment, retention, or release eligibility.
- No Completion or Payments API, IPC, payment, retention, release, or calculation behavior changed. The focused source regression is deferred with the full Web/Contracts/Payments verification pass; no test, lint, typecheck, build, API/DB, migration, or browser check was run for this slice.
- See [spec 333](../../333-payments-completion-defect-history/spec.md). BA-F16 and parent Payments tasks remain open.

### Independent review correction — approval versus DLP effectiveness

The Completion projection's `effective` field is true only when both a matching Owner CEO approval exists and DLP duration is configured. The Payments panel now displays `owner_ceo_approval` presence independently, shows DLP duration independently, and explains when approval, duration, or both are missing from the combined effective state. EN/AR source regression assertions cover both approval-missing and duration-missing scenarios. No API/payment behavior changed; regression and runtime verification remain deferred.
