# Design contract fresh verification

Base `72a7f2710337aacad6da0530deb4e76c82d3b1a8`; Design candidate only. These are synthetic contract checks, not HTTP, persistence, provider, signing, notification delivery, or owner acceptance. The exact final verification SHA is in the reviewer handoff.

## Verification commands

Node binary: `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node` (v22.23.2).

| Check | Result |
| --- | --- |
| `node contracts/scripts/validate-design.mjs` | Passed |
| `node --test contracts/scripts/validate-design.test.mjs` | 23/23 passed |
| `node --test contracts/scripts/validate-contracts.test.mjs` | Inherited 64/64 passed |
| `node --test contracts/scripts/validate-workflow-common.test.mjs` | 13/13 passed |
| `node contracts/scripts/validate-contracts.mjs` | Passed |
| `node contracts/scripts/validate-api-contracts.mjs` | Passed |
| Redocly lint + dereferenced bundle of `contracts/openapi/phases/design.yaml` | Passed |
| Public command examples and JSON/OpenAPI command enum/key parity | Passed, 9 operation-specific examples; missing rejection reason/revision and wrong route action rejected |
| `npm run lint:openapi --prefix contracts` using Node 22 | Passed; inherited health 4XX warning |
| `git diff --check` | Passed |

## Evidence keys and handoff

- `ISSUE` = `DES-NONEMPTY-ISSUE`, `DES-OWNER-RECEIPT`, plus the tests “issue needs nonempty exact revisions”, “issued package survives later source changes”, and “Owner receipt is distinct”. The full internal FileVersion pins remain on normalized commands and v2 events; public DTOs expose only FileVersion IDs.
- `COMMENT` = `DES-RESPONSE-AND-CORRECTION`, `DES-ASSIGNED-OWNER-CLOSE`, and the “resolve requires both response” test.
- `APPROVE` = `DES-MAJOR-BLOCKS-SIGNOFF`, `DES-CEO-APPROVAL`, `DES-CEO-REJECTION-WITH-REASON`, `DES-SIGNOFF-HISTORICAL-RETRY`, and sign-off/CEO, appointment, version, public-request, and retry tests. Rejection's reason and revision selector are public inputs; the decision record, prior approval ref, exact signer and Consultant revision request are server facts/events.
- `FREEZE` = `DES-FREEZE-COMPLETE-REGISTER`, an exact immutable `freezeResults` snapshot, `deriveTenderReadiness`, and complete-register/all-five tests. Tender must recheck this output against authoritative current packages at publication commit, including a section tender. `freezeRefs` returns five distinct package refs, exact public revision IDs and application FileVersion IDs only when ready.
- `HANDOFF` = `deriveApprovedRevisionHandoff`: approved exact drawing/revision, technical signer, different CEO actor, and Closed Major refs for Contracts. The endpoint and runtime implementation are downstream work.
- `CONCEPT` = `DES-CONCEPT-GATE-BLOCKS-SUBMISSION` and enabled/disabled concept test.
- Shared IDs remain `workflow-common/v1`, `event-envelope/v2`; phase IDs are `design/v1` and `design-fixture/v1` under `https://blueprint-authority.local/contracts/`. The event alternatives remain the two closed v2 types, with Design producer and typed action/source restrictions. Public event projection has its own closed `DesignPublicEventView`; a raw v2 event fails its validator.

## Exact source criterion → assertion → implementation task/gate

“Modeled” means a synthetic contract guard/reference check. “Partial” and “uncovered” identify work still needed for the full story. No row marks a story Done.

| Criterion | Named assertion in this candidate | Task/gate | Coverage |
| --- | --- | --- | --- |
| BA-D02 AC1 | Current drawing register service persists and projects project/discipline/number/title/type/nullable scale plus draft state; the source acceptance test is DesignDrawingRegistrationTest | D-02 | Source implemented; unverified |
| BA-D02 AC2 | Project drawing number is normalized case-insensitively, guarded in the service, and protected by a project/normalized-number unique index with duplicate/replay feature coverage | D-02 | Source implemented; unverified |
| BA-D02 AC3 | Nullable project-specific prefix setting and non-blocking registration mismatch warning added at source level; API/UI regressions pending bulk verification | D-02 | Source implemented; unverified |
| BA-D02 AC4 | Registration mutation checks current grant, active Design appointment, discipline assignment and freeze; current authorization is rechecked inside the transaction | D-01/D-02 | Source implemented; unverified |
| BA-D03 AC1 | Revision records pin exact immutable ControlledEvidence FileVersion/revision/parent references and server upload attribution; validate against current revision lifecycle sources | D-02/PL-05 | Source implemented; unverified |
| BA-D03 AC2 | Normalized per-drawing revision-code uniqueness is guarded in the service and by a database unique index; explicit optional same-drawing supersession is scoped, replay-stable, exposed in revision history, and protected from direct link mutation by a database trigger | D-02 | Source implemented; regression sources added; unverified (see `specs/269-design-revision-supersession/spec.md`) |
| BA-D03 AC3 | Immutable older revision references and issued snapshots remain; exact private previews now support a side-by-side view of two attached exact revisions. This is visual review only, not an automated drawing diff; source remains unverified. | D-02/D-07 | Partial; see `specs/234-design-revision-side-by-side-preview/spec.md` |
| BA-D03 AC4 | Successful revision-evidence attachment now links to the project comment inbox filtered by the exact drawing ID and preserves the filter through pagination. This is advisory only and does not link or resolve a specific comment. Source regression is unverified. | D-02 | Partial; see `specs/235-design-revision-comment-reminder/spec.md` |
| BA-D04 AC1 | `ISSUE`: nonempty, exact revision pins, cover, distinct Consultant sender/Owner recipient, server-derived unused number and sent time | D-03 | Modeled |
| BA-D04 AC2 | `ISSUE`: issued snapshot stays on original revision despite later source mutation | D-03 | Modeled |
| BA-D04 AC3 | Sent state and committed event; Owner DC notification delivery not modeled | D-03/PL-08 | Partial |
| BA-D04 AC4 | `ISSUE`: empty/wrong grant denies, no expected issue event/number | D-03 | Modeled |
| BA-D05 AC1 | `ISSUE`: Owner receipt has separate receivedAt and original sentAt remains | D-03 | Modeled |
| BA-D05 AC2 | An explicit positive project duration uses elapsed seconds and is snapshotted with the receipt; unset remains unset with no default, and no business-hour calendar is inferred. Regression now unsets project configuration after receipt and verifies the original due snapshot and under-review state remain. | D-03 | Source implemented; unverified (see `specs/257-design-transmittal-review-sla/spec.md`) |
| BA-D05 AC3 | Receipt persists and returns the exact assigned Owner Reviewer; assigned queue projects its exact transmittal. Web source now maps a current-authority `403` to inaccessible, returning no stale queue entries; notification delivery remains absent. | D-03 | Partial; denied source regression unverified |
| BA-D05 AC4 | No auto-approval in contract; overdue display/calc absent | D-03 | Partial |
| BA-D05 AC5 | `ISSUE`: wrong-company/appointment Owner DC denial | D-03 | Modeled |
| BA-D06 AC1 | Issued exact revision identity retained; PDF viewer absent | D-03/D-07 | Partial |
| BA-D06 AC2 | Prior immutable revision refs retained; comparison viewer absent | D-07 | Partial |
| BA-D06 AC3 | Issued snapshot remains exact after later revision; decision/read UI absent | D-03/D-07 | Partial |
| BA-D06 AC4 | Current project appointment/grant guard modeled; direct PDF API absent | D-07 | Partial |
| BA-D07 AC1 | Existing API persists exact revision, classification, text, server author, and time. The revision dashboard now exposes an EN/AR raise form through a same-origin exact-revision command and shows the server-time receipt; markup remains absent. Source regression is unverified. | D-04 | Partial; see `specs/236-design-comment-raise-workspace/spec.md` |
| BA-D07 AC2 | Open comment state and assigned Engineer; notification delivery absent | D-04 | Partial |
| BA-D07 AC3 | Same-origin route rejects unknown fields, malformed command IDs, unsupported classification, blank text, and text over 10,000 characters before forwarding; the API remains authoritative. Web source regression is unverified. | D-04 | Partial; see `specs/236-design-comment-raise-workspace/spec.md` |
| BA-D07 AC4 | Closed state and append-only transition history are exercised against MySQL; the new raise receipt presents the server-recorded timestamp. Markup remains absent, and the full history/detail browser acceptance is pending. | D-04 | Partial; receipt source in `specs/236-design-comment-raise-workspace/spec.md` |
| BA-D08 AC1 | `COMMENT`: response actor/text/time supplied; MySQL regression retains distinct increasing response cycles | D-04 | Modeled |
| BA-D08 AC2 | `COMMENT`: regression denies a valid same-project Consultant revision with its exact pinned FileVersion when it belongs to a different drawing, with no response or outbox write; the existing same-drawing exact FileVersion path remains positive. Comment detail links each correction to its exact drawing/revision anchor and controlled preview; authenticated viewer access remains unverified. | D-04 | Partial |
| BA-D08 AC3 | `COMMENT`: response AND linked correction permit Resolved; notification delivery absent | D-04 | Partial |
| BA-D08 AC4 | `COMMENT`: missing response or correction denies Resolved; prior cycles persist through later dispute/resolution | D-04 | Modeled |
| BA-D09 AC1 | `COMMENT`: resolved and assigned Owner Reviewer required; append-only history retains actors, explanations, and state transitions. The authenticated comment detail page renders the transition timeline with locale-aware timestamps and actor IDs; runtime/browser verification and remaining AC coverage are pending. | D-04 | Source implemented; unverified |
| BA-D09 AC2 | MySQL regression verifies Owner explanation and return-to-queue across repeated disputes | D-04 | Modeled |
| BA-D09 AC3 | MySQL regression verifies two complete dispute/response/correction/resolution cycles with strictly increasing response cycles; arbitrary-duration lifecycle verification remains pending | D-04 | Partial |
| BA-D09 AC4 | `COMMENT`: Consultant/wrong-target/unassigned close denied | D-04 | Modeled |
| BA-D10 AC1 | `APPROVE`: every non-Closed Major on drawing blocks, Minor alone does not | D-05 | Modeled |
| BA-D10 AC2 | `APPROVE`: assigned reviewer, exact submitted revision and event attribution; persisted poststate not exercised | D-05 | Partial |
| BA-D10 AC3 | CEO approve/reject now records one persistent project inbox notice inside the decision transaction for the exact submitted revision owner. The resolver binds the immutable decision event, submission/FileVersion/business version, active submitter, and current Design discipline read grant; the safe projection has only a fixed code and exact revision-history target. EN/AR labels and API/Web regressions are added but unexecuted. | D-05/PL-16 | Source implemented; unverified |
| BA-D10 AC4 | `APPROVE`: wrong assignment/version and stale command deny | D-05 | Modeled |
| BA-D11 AC1 | Signed-off exact revision fact; current revision-list response includes scoped immutable sign-off/decision history. A project-scoped read-only Owner CEO queue now projects only pending exact revisions with persisted matching sign-off, exact business/concurrency versions, and action capabilities from current CEO grants. Each row links to exact revision history. | D-05 | Source implemented; unverified |
| BA-D11 AC2 | `APPROVE`: current assigned CEO, prior signoff, distinct actors and exact revision; endpoint now exposes persisted signer/decider IDs, source versions, record IDs and timestamps. Fresh persistence execution remains pending. | D-05 | Source implemented; unverified |
| BA-D11 AC3 | `APPROVE`: nonblank reason and exact revision required; rejection decision retains earlier signoff and presents the exact rejection reason in localized revision history. The submitter receives a separate fixed-code in-app notice; the reason is not included in notification data. No external email is sent. | D-05/PL-16 | Source implemented; unverified |
| BA-D11 AC4 | `APPROVE`: missing signoff, CEO assignment, current grant or distinct signer denies approval/rejection. Queue/history reads are limited to the same project and disciplines with an existing CEO approve/reject grant. | D-05 | Modeled; new projection and read scope unverified |
| BA-D12 AC1–4 | Coordination blocker lifecycle remains outside this slice | D-06 | Uncovered |
| BA-D13 AC1 | `FREEZE`: complete authoritative register, Approved current drawings, Closed Majors, exact included refs, actor event | D-05/G1 | Modeled |
| BA-D13 AC2 | `FREEZE`: unapproved drawing or non-Closed Major denies; source returns exact drawing/Major-comment blocker references without mutation. Existing API regression covers the denial and blocker list; no fresh execution was performed in this batch. | D-05/G1 | Source implemented; unverified |
| BA-D13 AC3 | Frozen discipline blocks new drawing registration, revision reservation, and evidence attach/upload; current package reads bind exact included revision refs to the freeze version. Existing API regression coverage remains unverified in this batch. | D-05/G1 | Source implemented; unverified |
| BA-D13 AC4 | Formal prepublication unfreeze is implemented with current `owner-ceo` project scope, required reason, versioned receipt, audit, outbox, and retained freeze history. Fresh MySQL verification of the current regression and authenticated browser workflow remain open. | D-05/G1 | Source implemented; unverified |
| BA-D14 AC1 | `FREEZE`: all five distinct frozen/approved packages produce ready with exact refs; Tender action absent | D-05/G1 | Partial |
| BA-D14 AC2 | `FREEZE`: any unfrozen package blocks regardless of tender scope; section publication test belongs to Tender | D-05/G1 | Partial |
| BA-D14 AC3 | Missing discipline IDs returned and no ready refs; drawing-condition response/Tender commit absent | D-05/G1 | Partial |
| BA-D14 AC4 | `FREEZE`: reverting one package to draft reblocks; unfreeze command absent | D-05/G1 | Partial |
| BA-D15 AC1–4 | Assigned Owner review queue and exact received timestamps already exist; the active review UI now adds locale-aware elapsed age from the server-recorded receipt time. It is informational only and does not infer SLA status. Digest delivery and remaining queue coverage are absent; no auto-approval remains an explicit boundary. Source and regression are unverified. | D-06/PL-08 | Partial |
| BA-D16 AC1–4 | Export command is explicitly unevaluated; exact-history PDF/mutation/scope behavior not implemented | D-06 | Uncovered |
| BA-D17 AC1 | Versioned Architectural concept file/decision history is available through the scoped Design API and dashboard; source remains unverified. | D-01 | Source implemented; unverified |
| BA-D17 AC2 | Enabled-gate Architectural drawing submission now atomically records an immutable Design-owned link to the approved concept submission, decision, FileVersion, and business version; concept history returns at most 100 newest linked drawings per concept with an exact count and explicit truncation state. Disabled submissions intentionally have no link. | D-01 | Source implemented; unverified |
| BA-D17 AC3 | `CONCEPT`: enabled gate denies formal Architectural submission without an exact approved concept; revise does not count. Regression source is unverified. | D-01 | Source implemented; unverified |
| BA-D17 AC4 | `CONCEPT`: disabled gate permits Architectural submission without a concept link; regression source is unverified. | D-01 | Source implemented; unverified |
| BA-D18 AC1 | `DesignWorkspaceAccess` enumerates the five disciplines and the scoped policy accepts a Design-phase discipline selector under an explicit `ALL_DISCIPLINES` read grant; a feature regression source covers the Lead Architect role with a current appointment and no write permission | D-01 | Partial; source unverified |
| BA-D18 AC2 | General Consultant Engineer appointment/assignment boundary; Lead Architect write specialization absent | D-01/D-02 | Partial |
| BA-D18 AC3 | Broad-read feature regression source covers all five disciplines and denies lead assignment without `design.discipline.configure`; wrong-company, revoked-grant, and discipline-specific denial cases remain for bulk verification | D-01 | Partial; source unverified |
| BA-D18 AC4 | `ISSUE` requires Consultant DC; Lead Architect preparation path absent | D-03 | Partial |
| BA-D19 AC1 | Exact private internal FileVersion pin modeled; conversion dispatch absent | D-07/PL-15 | Partial |
| BA-D19 AC2 | Issued exact source revision retained; Autodesk viewer absent | D-07/PL-15 | Partial |
| BA-D19 AC3 | No conversion status/same-revision PDF fallback | D-07/PL-15 | Uncovered |
| BA-D19 AC4 | Revoked-grant denial/public projection privacy tested; direct viewer/file access absent | D-07/PL-15 | Partial |
| BA-D19 AC5 | Exact revision state is localized and displayed inside the in-page private evidence preview for all seven OpenAPI statuses (`awaiting_evidence`, `draft`, `submitted`, `pending-ceo-approval`, `approved`, `rejected`, `frozen`). Focused regression source exists but is unrun; CAD derivative/viewer behavior remains a separate PL-15 gate. | D-07/PL-15 | Partial; source unverified |
| DEC-14 | `CONCEPT` enabled/disabled architectural formal submission | D-01 | Modeled |
| DEC-16 | `FREEZE` has all-five readiness independent of section scope; Tender publication must recheck | G1/T-01 | Partial |
| DEC-17 | `ISSUE` DC authority and general scoped grant; Lead Architect read/write matrix remains | D-01/D-03 | Partial |
| DEC-25 | Exact private pin/public projection split and no raw storage fields in DTO; provider/viewer behavior remains | D-07/PL-15 | Partial |

G2 downstream is partial: `HANDOFF` supplies exact approved revision, Closed Major refs, and distinct technical/CEO actors for Contracts. Tender award/LOA and Contracts shop approval remain foreign slices. No `BA-D*` story is accepted or Done by this candidate.

## Current limits and interface notes

`validateDesign({ overrideFixture?: object })` is the standalone validator; override is a shallow top-level merge. `deriveTenderReadiness(facts)` returns `{ ready, missing, freezeRefs }`; Tender must re-read and recheck on publication. `deriveApprovedRevisionHandoff(facts, drawingRef)` returns a closed approval summary for Contracts or `null`. `projectDesignEvent(event)` returns a closed browser projection; it is not raw event v2. The internal normalized `DesignCommand` and v2 event retain full FileVersion pins, including opaque object version and checksum. Public `DesignCommandWire` accepts application FileVersion IDs and exact target/version, and requires `revisionId` for drawing decisions plus a nonblank `reason` for CEO rejection. The server resolves source pins, checks the route/target relationship, and computes the input fingerprint including the reason. A rejection reason is recorded in phase-owned decision facts and is not a caller-selected authority or state. No public response or projection includes private storage data.

`ScopeRef.companyId` in the shared workflow shape is treated as record scope in this candidate. It is not proof that the actor belongs to that company. Authority comes from the current actor grant's companyId, active appointment and project party match. Consultant issue and Owner receipt/signoff in one project use distinct legitimate companies; the wrong-company appointment test denies. The exact scope and event attribution membership mapping remain a proposed integration clarification, not an accepted shared change.

The fixture covers one assigned Reviewer. It does not choose multi-reviewer aggregation. SLA calendars/durations, coordination-blocker policy, draft registration transitions, reopening/invalidation after signoff, postpublication unfreeze, appointment-departure lifecycle, actual signature, Autodesk conversion and HTTP/MySQL/outbox behavior remain explicitly outside this contract slice.

## Design review discipline localization checkpoint — 2026-11-10 (source implementation; verification deferred)

- The Owner transmittal receipt and assigned-review queue now localize the five canonical Design discipline identifiers through the existing EN/AR project dictionaries. Unknown source values remain visible with automatic text direction; revision codes keep their own bidi boundary. Previously both queues displayed the raw English API values in Arabic.
- Added source assertions to `apps/web/scripts/design-transmittal-localization.test.mjs`. No API, permission, or review behavior changed. No tests, typecheck, lint, build, or browser walkthrough were run; D-03/W-05 remain open pending bulk verification and role walkthrough.
