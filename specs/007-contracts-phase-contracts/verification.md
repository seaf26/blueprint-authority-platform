# Fresh verification and integration handoff

## Status and scope

PL-01 Contracts-phase contract candidate, based on `72a7f2710337aacad6da0530deb4e76c82d3b1a8`. Fresh verification corrected the candidate in the assigned worktree. This is a synthetic contract and proposed API, not a persisted service or accepted story. Seaf review and serial integration remain separate gates. No provider, runtime server, appointment lifecycle, or legal signature method was activated.

The owned surface is `contracts-phase/v1`, `contracts-phase-fixture/v1`, `contracts/openapi/phases/contracts-phase.yaml`, `validateContractsPhase`, and the fixture. It consumes exact accepted LOA/tender/addenda/rule references, Design revision decisions, Identity grants and assigned appointment facts, and Controlled Evidence FileVersion IDs/checksums. It produces bounded `workflow.transition.committed` v2 examples with `contracts-phase@1.0.0`; `site.activate` requires a public and normalized exact handover selector equal to `ContractAggregate.requiredHandoverRef`, then sources that same handover revision in the event. Shop actions source the exact shop revision, and `programme.approve` sources the exact programme revision. No shared schema is changed. The standalone OpenAPI candidate still needs aggregate route reconciliation; there is no central suite registration in this ownership.

This continuation aligns the consumer with the Design producer at `5b9d1c61420ea7d58b8a9438f21d1d953740087a`. Design publishes `design.drawing-revision` refs and a project/company scoped source before a contract exists. The fixture carries its actual pending v8 and approved v9 revision identities, original Design FileVersion evidence, decision actors, Major comment states, and the v9 `deriveApprovedRevisionHandoff` projection. The Contracts shop binds the exact Design record ref and `currentRevision.revisionId` to its own contract scoped shop record; Design evidence keeps the original project/consultant scope and owning Design version. `designConsultantCompanyId` records the project relationship without adding a fabricated `contractId` to Design. An approved shop decision requires a matching approved handoff, both Design decision actors, and closed Major comments. Runtime integration must obtain this projection from the authoritative Design producer and resolve its original FileVersion; this fixture does not grant Design access or recalculate Design approval.

Company authority comes from `project.ownerCompanyId`, `contract.awardedCompanyId`, or the effective `executionAppointments[n].companyId`, matched to the current grant's home `companyId` and exact project/contract scope. Owner, Contractor and Consultant are intentionally different companies in the positive fixture. `ScopeRef.companyId` is preserved as source metadata but is not used to infer actor membership; the accepted shared contract does not assign it a uniform owner/actor meaning. Event `attribution.organisationId` is checked against the already-authorised grant only as a proposed phase event binding, not used to grant access. Foreign controlled evidence retains its original owner version and scope and is matched to its authoritative FileVersion entry before its project/contract relationship is checked.

Internal normalized commands and v2 events carry full `EvidenceRef` pins, including opaque `objectVersionId`, for the exact terms, handover, shop or programme FileVersion. Empty pins and changed object version/checksum are rejected. The proposed public HTTP DTO is a separate closed projection: it exposes application `file_version_id` and exact revision selectors, and the server must resolve those against authoritative controlled evidence. It does not serialize `objectVersionId`, storage keys, signed URLs, or raw v2 event payloads to browsers. This transport mapping is proposed for integration review; it does not alter shared schemas.

The draft creation wire request now carries `accepted_loa_revision` and `terms_file_version_id` in a dedicated closed `CreateDraftRequest`. These map to the internal `acceptedLoaRevision`, `termsFileVersionId`, and server-resolved immutable terms `EvidenceRef`. The normalized action checks both selectors against the exact contract LOA and terms source before returning a new or historical result. Wrong/missing selectors deny or fail schema validation; public actor, grant, state and storage fields fail the closed request. This assumes an authoritative accepted LOA and controlled terms FileVersion already exist. It does not claim a terms authoring service or let the caller set award facts.

The authoritative `requiredHandoverRef` is supplied per Active contract; a Draft contract has no Site handover requirement yet. This candidate does not choose a new requirement or implement a general multi-handover lifecycle. The activation request and normalized command must name exactly that ref. The evaluator resolves its signed record, supporting FileVersion, effective date, and committed event source from the same ID/version.

## Exact criterion mapping

`CP-*` names identify executable transitions. A fixture assertion proves only its stated guard, not the full story or a runtime feature.

| Criterion | Named assertion and task/gate | Proven boundary or gap |
| --- | --- | --- |
| BA-M01.1 | `CP-LOA-DRAFT`, `acceptedLoaMatches`, `CreateDraftRequest`; M-01/G2 | Draft request names exact accepted LOA and terms FileVersion; evaluator checks accepted awarded company/package, value/currency, tender, addenda and penalty-rule ref. Award record beyond LOA is supplied, not fetched. |
| BA-M01.2 | `exactContractTerms`, configured roles and `completionDate`; M-01 | FileVersion bound proposed terms, date and submitter roles. Payment and inspection terms have no typed model yet. |
| BA-M01.3 | missing/declined LOA corruption; M-01/G2 | Denies creation. |
| BA-M01.4 | reviewed `recordedDifferences` value/currency/rule checks; M-01 | Exact source/revised values, reason and two current scoped reviewers required. Other term differences and legal review remain outside this candidate. |
| BA-M02.1 | same-version signed terms evidence; M-01 | The programme workspace now offers a bilingual, human-operated preview of only the exact original terms FileVersion pinned by `contracts.terms_file_version_id`. The server requires current `contract.read`, exact project and Contract scope, `contract-terms` ownership, current business version, and original lifecycle; the browser cannot supply a FileVersion ID. No comparison/signature/activation/edit/amendment action or legal effect is implemented. API/Web regressions are source-only and acceptance remains unverified. |
| BA-M02.2 | `CP-SAME-VERSION-SIGNATURES`, Active invariant; M-01 | CEO and awarded Director, current grants/company, same business version; second signature is the command actor. Consent/signature method remains external. |
| BA-M02.3 | stale/mixed signature tests; M-01 | Old version cannot activate current version. |
| BA-M02.4 | closed command and immutable controlled terms; M-01 | No in-place term edit action; amendment/VO lifecycle remains quarantined. |
| BA-M03.1 | `executionAppointments` exact project/contract/org/date/RE/reviewers; M-01 | Effective appointment is supplied fact; CEO appointment command and lifecycle not here. |
| BA-M03.2 | current execution grants plus appointment company; M-01 | Named users are checked on exact contract and discipline, no generic consultant authority. |
| BA-M03.3 | Design `designDecisionActorIds` versus current reviewer actor; M-01/M-02 | Both technical signer and CEO decision actor are blocked from deciding the dependent shop revision. |
| BA-M03.4 | revoked appointment/unassigned reviewer corruption; M-02 | No ownerless shop decision. Missing-assignment reason response is not modeled. |
| BA-M04.1 | `CP-WARNED-UNAPPROVED-SHOP-SUBMISSION`, exact shop/design/FileVersion; M-02 | Exact revision and discipline recorded. Drawing number/title, upload time and notification are not modeled. |
| BA-M04.2 | `CP-MISSING-CONFIGURED-SUBMITTER`, wrong company/revoked grant; M-02 | Contract-selected current submitter role enforced. |
| BA-M04.3 | confirmed warning and no approval/field-use result; M-02 | Warning confirmation is tested. Warning message/log is not persisted here. |
| BA-M04.4 | committed shop source/revision; M-02 | No resubmission chain or Document Controller notification yet. |
| BA-M05.1 | exact `shopAssignments` reviewer/discipline; M-02 | Assignment time and Under Review state not modeled. |
| BA-M05.2 | exact shop/design facts in evaluator; M-02 | Prior review comments not modeled. |
| BA-M05.3 | wrong assignment, appointment and design-decision actor tests; M-02 | Contract/discipline and duty conflict denied. |
| BA-M05.4 | none; M-02 | RE queue, elapsed time and private list response remain runtime work. |
| BA-M06.1 | `CP-APPROVED-SHOP-DECISION`, decision enum and rejection-reason guard; M-02 | Exact revision decision checked; reviewer time/comments and positive rejection case not yet modeled. |
| BA-M06.2 | `CP-OPEN-MAJOR-DENIES-APPROVAL`, exact approved handoff tests; M-02 | Unapproved Design, altered signer/CEO history, or open Major denies shop approval. |
| BA-M06.3 | `CP-APPROVED-SHOP-DECISION` and derived `fieldRegister`; M-02 | Exact eligible field reference is proven; no persisted promotion or notification. |
| BA-M06.4 | negative decision reason guard; M-02 | No resubmission/history transition yet. |
| BA-M08.1 | exact programme/FileVersion/activity fields; M-04 | Version, discipline, dates, predecessors, resources, milestone ref modeled; duration/cash flow and upload service absent. |
| BA-M08.2 | none; M-04 | Extraction/correction UI absent. |
| BA-M08.3 | `CP-PROGRAMME-RE-OVERRIDE`, date derivation and missing override test; M-04 | Latest activity planned end is compared with signed contract completion date; mismatch cannot approve absent exact reasoned RE override. |
| BA-M08.4 | none; M-04 | Rejected/revised programme history absent. |
| BA-M09.1 | programme facts and appointed reviewer grant; M-04 | Critical path/review record not modeled. |
| BA-M09.2 | none; M-04 | Rejection/comment/notification transition absent. |
| BA-M09.3 | exact approval event; M-04 | Durable baseline lock and dates are not produced. |
| BA-M09.4 | exact programme version, RE actor, reason/current grant; M-04 | Override guard proven; no EOT inferred. |
| BA-M10.1–4 | none; M-04 | Weekly actuals, comparison, corrections and scoped progress API remain implementation work; no baseline-free actual is claimed. |
| BA-M11.1 | `ContractSiteHandoverTest::test_signoff_readiness_requires_an_exact_current_contract_scoped_attachment_and_keeps_history_immutable`; M-05 | Attachment completeness is guarded at sign-off readiness and the Site-activation write path. Acceptance remains unverified pending the coordinated bulk pass. |
| BA-M11.2 | `CP-HANDOVER-UNLOCKS-WITH-PENDING-PROGRAMME`; M-05/G3 | Exact version has designated Owner PM, awarded Site Manager and appointed RE signatures. |
| BA-M11.3 | missing-signature corruption; M-05/G3 | Activation denied; named missing-party response not modeled. |
| BA-M11.4 | authoritative revised handover selection with old signed/new unsigned fixture corruption; M-05/G3 | The explicitly required revised ID/version must collect all three signatures. A prior signed revision cannot unlock it; no arbitrary highest-version selection occurs. |
| BA-M12.1 | Active/signed contract and handover guards; M-05/G3 | Site activation denied if unmet; IR command/diagnostics outside this slice. |
| BA-M12.2 | exact command/contract handover selector and event source; M-05/G3/DEC-20 | Pending programme does not block intended contract; wrong ID/version and cross-contract selectors deny. |
| BA-M12.3 | `ContractSiteHandoverTest::test_handover_revision_remains_versioned_without_legal_signatures_or_site_activation` asserts the exact effective date in the versioned handover event source; M-05 | Clock calculation remains unmodeled. This source assertion was added on 2026-11-12 and awaits deferred API verification. |
| BA-M12.4 | `CP-OTHER-CONTRACT-HANDOVER` and counterfactual completed-handover test; M-05/G3 | Other Active contract has its own Owner PM grant and Execution appointment yet remains locked until its own handover. |
| BA-M13.1 | derived `fieldRegister` and matching pending-programme public example; M-02 | One exact approved revision/discipline is exposed; durable current-version selection across revisions remains runtime work. |
| BA-M13.2 | ineligible/open-Major field-register corruption; M-02 | Blocked revision cannot enter eligible register. The Contract handover workspace now has a separate bilingual history panel for exact `not-for-site-use` records with reason and technical references; deferred regression sources `apps/web/scripts/contract-field-document-history.test.mjs` and `apps/web/scripts/contract-field-document-history-ui.test.mjs` are unexecuted. |
| BA-M13.3–4 | P: existing Contracts API and strict BFF expose exact `not-for-site-use` history through scoped Contract reads; the handover workspace now presents that history with a distinct status, reason and exact technical references. Deferred UI regression source `apps/web/scripts/contract-field-document-history-ui.test.mjs` added. | Runtime grant/appointment scope, source integrity, coordinated verification, and full bilingual browser acceptance remain pending. |
| BA-M14.1 | exact source FileVersion ID/hash/owner version registry; M-06 | File identity and shop/design references tested; no upload workflow. |
| BA-M14.2–5 | none; M-06/PL-15 | Autodesk/PDF viewer, conversion states, and private session authorisation require later API/runtime work. |
| BA-PEN03.1–4 | none; P-03 | Rejection count and Pending charge calculation quarantined. |
| BA-PEN05.2–3 | none; P-05 | EOT is not the programme mismatch override; dual EOT decisions/recalculation remain outside this candidate. |

## Verification and limits

Focused tests cover genuine committed and denied draft, signature, shop, programme and handover cases; corruption checks include wrong signer/company/version, missing accepted LOA, unreviewed award difference, missing/wrong draft source selectors (including a historical retry), missing appointment, wrong shop assignment, altered FileVersion hash/object version, empty evidence, wrong handover ID/version/cross-contract selector, prior signed versus authoritative unsigned revision, wrong event source/attribution/result, stale new command, completed retry, conflicting retry and revoked historical access. The Design boundary checks accept its project/company scope without `contractId`, then deny a foreign project or consultant company, swapped business version or revision ID, foreign shop contract, changed original evidence scope/checksum, false approval state/handoff, changed decision actors, and either Design decision actor reviewing the dependent shop. Expected outcomes are assertions only; `deriveOutcome` reads fixture facts and command action. Closed public wire requests exclude client-supplied actor/company/state/approval, and the public bundle test rejects storage metadata. The public shop requests and field list expose `design_revision_id` beside the Design record ref; the server must resolve them against the authoritative revision. The OpenAPI public read contains only bounded references/status, not award values, grants or private signed terms.

A green synthetic fixture does not establish persistence, transactions/outbox, runtime authorisation, CAD conversion, notifications, legal effects, financial calculation or complete BA-M stories. The typed Phase command schema includes an internal `grantId` lookup; the public wire request never accepts it. The serial integrator must connect current Identity and evidence lookups, register the owned validator/OpenAPI after review, and keep shared contracts unchanged. No main merge or deployment is authorised by this result.

## Node 22 review checks (2026-10-23)

Installed binary: `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node`, `v22.23.2`.

- `node --test contracts/scripts/validate-contracts-phase.test.mjs`: **22/22** focused tests pass, including exact required handover selection, Design producer handoff and source guards, draft source selector parity, Redocly dereferenced bundle parsing, JSON-schema validation of every public example, and rejection of storage metadata in the public projection.
- `node contracts/scripts/validate-contracts-phase.mjs`: pass; 13 transitions, six committed v2 event samples, one derived eligible field reference.
- `node --test contracts/scripts/validate-contracts.test.mjs`: **64/64** inherited tests pass.
- `node contracts/scripts/validate-contracts.mjs`: four inherited fixture suites pass.
- `node contracts/scripts/validate-api-contracts.mjs`: inherited API regression passes.
- `node contracts/scripts/validate-workflow-common.mjs`: inherited shared workflow fixture passes.
- `node contracts/node_modules/@redocly/cli/bin/cli.js lint contracts/openapi/phases/contracts-phase.yaml`: pass without warnings.
- `node contracts/node_modules/@redocly/cli/bin/cli.js bundle contracts/openapi/phases/contracts-phase.yaml --dereferenced --output /tmp/contracts-phase-v22-review.bundle.json --ext json`: pass; Node parsed the JSON and confirmed the 3.1.0 version and phase paths. Temporary bundle removed.
- `git diff --check`: pass. Only assigned Contracts-phase files changed; all accepted shared and foreign phase files remain byte-unchanged.

No task listener was started. At the final review check, the separately owned preview at `127.0.0.1:18081/dashboard/default` was unavailable: PID 40895 and its port listener were absent. This verifier did not touch that process or the shared browser. The integrator should check the owner preview separately.

## BA-M12.3 effective-date event source follow-up — 2026-11-12

- Handover creation already persisted the effective date in audit metadata; revised handovers persisted the new date but omitted it from the revision audit and committed event source. Creation and revision now include `handoverFacts.recordRef` and `handoverFacts.effectiveDate` in their outbox payload; the revision audit metadata records the same exact date.
- The focused API regression asserts the v1 and v2 event dates and complete handover references, creation and revision audit metadata, and persisted v2 date. This is source-only evidence; no API test was run. No clock calculation, signature policy, Site activation, commercial terms, migration, or provider behavior changed.
- Verification is deferred per the coding batch: targeted Pint completed for the repository change and passed on the strengthened test file; `git diff --check` passed. No test command was run.

## BA-M02.1 runtime preview checkpoint — 2026-11-13

Added a read-only EN/AR terms preview to the Contract programme workspace. Its API resolves the terms FileVersion only from the current Contract row after `contract.read`, then requires the exact project, Contract scope, `contract-terms` owner tuple, current Contract business version, and original lifecycle before private streaming. No FileVersion selector or storage metadata is exposed to the browser. Added deferred API and Web regression sources and the public route inventory/OpenAPI entry. `php -l` passed for the new service, controller, API regression source, and route file; `git diff --check` passed. No tests, lint, typecheck, build, database, or browser checks were run. BA-M02.1 acceptance remains unverified.

### M-01 follow-up brief — private terms delivery failure (2026-11-13)

- **Owned files:** `apps/api/tests/Feature/Contracts/ContractTermsPreviewTest.php` and this checkpoint.
- **Required behavior:** a failed private object-store open returns retryable HTTP 503 and writes no scoped delivery audit; service/controller inspection confirms the existing `unavailable` mapping already implements this behavior.
- **Base revision:** `617855be94ecfb15920a8f8eaf9332df552540e0` on `dev`.
- **Checks:** `php -l apps/api/tests/Feature/Contracts/ContractTermsPreviewTest.php` — passed (`No syntax errors detected`); `git diff --check` — passed. No tests, broader validators, or runtime checks were run.
- **Next dependency:** include the regression in the coordinated Contracts API/MySQL pass and independent review. M-01/BA-M02.1 remains unverified.
