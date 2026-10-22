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
| BA-D02 AC1 | `DesignAggregate` has project/discipline/number/status; title/type/scale not modeled | D-02 | Partial |
| BA-D02 AC2 | No namespace uniqueness command test | D-02 | Uncovered |
| BA-D02 AC3 | No prefix warning output | D-02 | Uncovered |
| BA-D02 AC4 | Current appointment/grant/assignment guards on formal submission; register mutation absent | D-01/D-02 | Partial |
| BA-D03 AC1 | Exact immutable `sourceEvidence` FileVersion/revision/parent refs; uploader/server time absent | D-02/PL-05 | Partial |
| BA-D03 AC2 | No duplicate revision-code command guard | D-02 | Uncovered |
| BA-D03 AC3 | Older revision refs and issued snapshot survive; viewer/comparison absent | D-02/D-07 | Partial |
| BA-D03 AC4 | No comment-link reminder on upload | D-02 | Uncovered |
| BA-D04 AC1 | `ISSUE`: nonempty, exact revision pins, cover, distinct Consultant sender/Owner recipient, server-derived unused number and sent time | D-03 | Modeled |
| BA-D04 AC2 | `ISSUE`: issued snapshot stays on original revision despite later source mutation | D-03 | Modeled |
| BA-D04 AC3 | Sent state and committed event; Owner DC notification delivery not modeled | D-03/PL-08 | Partial |
| BA-D04 AC4 | `ISSUE`: empty/wrong grant denies, no expected issue event/number | D-03 | Modeled |
| BA-D05 AC1 | `ISSUE`: Owner receipt has separate receivedAt and original sentAt remains | D-03 | Modeled |
| BA-D05 AC2 | SLA duration/calendar/due-time calculation remains a product choice | D-03 | Uncovered |
| BA-D05 AC3 | One exact assigned Owner Reviewer in receipt; queue and notification delivery absent | D-03 | Partial |
| BA-D05 AC4 | No auto-approval in contract; overdue display/calc absent | D-03 | Partial |
| BA-D05 AC5 | `ISSUE`: wrong-company/appointment Owner DC denial | D-03 | Modeled |
| BA-D06 AC1 | Issued exact revision identity retained; PDF viewer absent | D-03/D-07 | Partial |
| BA-D06 AC2 | Prior immutable revision refs retained; comparison viewer absent | D-07 | Partial |
| BA-D06 AC3 | Issued snapshot remains exact after later revision; decision/read UI absent | D-03/D-07 | Partial |
| BA-D06 AC4 | Current project appointment/grant guard modeled; direct PDF API absent | D-07 | Partial |
| BA-D07 AC1 | Comment exact revision/classification/text/author fields; markup, server time, raise command absent | D-04 | Partial |
| BA-D07 AC2 | Open comment state and assigned Engineer; notification delivery absent | D-04 | Partial |
| BA-D07 AC3 | No executable raise-command invalid-text path | D-04 | Uncovered |
| BA-D07 AC4 | Closed state enum; full transition history read absent | D-04 | Partial |
| BA-D08 AC1 | `COMMENT`: response actor/text/time supplied; repeated-message retention not exercised | D-04 | Partial |
| BA-D08 AC2 | `COMMENT`: correcting revision resolves to same drawing and exact FileVersion; viewer absent | D-04 | Partial |
| BA-D08 AC3 | `COMMENT`: response AND linked correction permit Resolved; notification delivery absent | D-04 | Partial |
| BA-D08 AC4 | `COMMENT`: missing response or correction denies Resolved; stored prior cycles not modeled | D-04 | Partial |
| BA-D09 AC1 | `COMMENT`: resolved and assigned Owner Reviewer required; full decision audit record absent | D-04 | Partial |
| BA-D09 AC2 | Dispute explanation/return-to-queue not modeled | D-04 | Uncovered |
| BA-D09 AC3 | Unlimited dispute/response cycles not modeled | D-04 | Uncovered |
| BA-D09 AC4 | `COMMENT`: Consultant/wrong-target/unassigned close denied | D-04 | Modeled |
| BA-D10 AC1 | `APPROVE`: every non-Closed Major on drawing blocks, Minor alone does not | D-05 | Modeled |
| BA-D10 AC2 | `APPROVE`: assigned reviewer, exact submitted revision and event attribution; persisted poststate not exercised | D-05 | Partial |
| BA-D10 AC3 | CEO-decision notification event shape; queue delivery absent | D-05/PL-08 | Partial |
| BA-D10 AC4 | `APPROVE`: wrong assignment/version and stale command deny | D-05 | Modeled |
| BA-D11 AC1 | Signed-off exact revision fact; CEO queue/read history absent | D-05 | Partial |
| BA-D11 AC2 | `APPROVE`: current assigned CEO, prior signoff, distinct actors and exact revision; stamp persistence absent | D-05 | Partial |
| BA-D11 AC3 | `APPROVE`: nonblank reason and exact revision required; rejection decision retains earlier approval and sign-off refs and requests Consultant revision; delivery/queue/persistence absent | D-05 | Partial |
| BA-D11 AC4 | `APPROVE`: missing signoff, CEO assignment, current grant or distinct signer denies approval/rejection | D-05 | Modeled |
| BA-D12 AC1–4 | Coordination blocker lifecycle remains outside this slice | D-06 | Uncovered |
| BA-D13 AC1 | `FREEZE`: complete authoritative register, Approved current drawings, Closed Majors, exact included refs, actor event | D-05/G1 | Modeled |
| BA-D13 AC2 | `FREEZE`: unapproved drawing or nonClosed Major denies; blocker listing response absent | D-05/G1 | Partial |
| BA-D13 AC3 | Frozen membership reference is immutable in fixture; runtime add/replace rejection absent | D-05/G1 | Partial |
| BA-D13 AC4 | Formal prepublication unfreeze with Owner CEO reason/history absent | D-05/G1 | Uncovered |
| BA-D14 AC1 | `FREEZE`: all five distinct frozen/approved packages produce ready with exact refs; Tender action absent | D-05/G1 | Partial |
| BA-D14 AC2 | `FREEZE`: any unfrozen package blocks regardless of tender scope; section publication test belongs to Tender | D-05/G1 | Partial |
| BA-D14 AC3 | Missing discipline IDs returned and no ready refs; drawing-condition response/Tender commit absent | D-05/G1 | Partial |
| BA-D14 AC4 | `FREEZE`: reverting one package to draft reblocks; unfreeze command absent | D-05/G1 | Partial |
| BA-D15 AC1–4 | Queues, ages and digests not modeled; no auto-approval is an asserted boundary only | D-06/PL-08 | Uncovered |
| BA-D16 AC1–4 | Export command is explicitly unevaluated; exact-history PDF/mutation/scope behavior not implemented | D-06 | Uncovered |
| BA-D17 AC1 | Concept file/decision history absent | D-01 | Uncovered |
| BA-D17 AC2 | Link of approved concept version to later drawing absent | D-01 | Uncovered |
| BA-D17 AC3 | `CONCEPT`: enabled gate denies formal Architectural submission without approved concept; revise does not count | D-01 | Modeled |
| BA-D17 AC4 | `CONCEPT`: disabled gate permits formal submission without approval; history retention absent | D-01 | Partial |
| BA-D18 AC1 | Lead Architect cross-discipline read not implemented | D-01 | Uncovered |
| BA-D18 AC2 | General Consultant Engineer appointment/assignment boundary; Lead Architect write specialization absent | D-01/D-02 | Partial |
| BA-D18 AC3 | Wrong company/grant/assignment denied; cross-discipline Lead Architect test absent | D-01 | Partial |
| BA-D18 AC4 | `ISSUE` requires Consultant DC; Lead Architect preparation path absent | D-03 | Partial |
| BA-D19 AC1 | Exact private internal FileVersion pin modeled; conversion dispatch absent | D-07/PL-15 | Partial |
| BA-D19 AC2 | Issued exact source revision retained; Autodesk viewer absent | D-07/PL-15 | Partial |
| BA-D19 AC3 | No conversion status/same-revision PDF fallback | D-07/PL-15 | Uncovered |
| BA-D19 AC4 | Revoked-grant denial/public projection privacy tested; direct viewer/file access absent | D-07/PL-15 | Partial |
| BA-D19 AC5 | Decision state in internal aggregate; frozen/site UI label absent | D-07/PL-15 | Partial |
| DEC-14 | `CONCEPT` enabled/disabled architectural formal submission | D-01 | Modeled |
| DEC-16 | `FREEZE` has all-five readiness independent of section scope; Tender publication must recheck | G1/T-01 | Partial |
| DEC-17 | `ISSUE` DC authority and general scoped grant; Lead Architect read/write matrix remains | D-01/D-03 | Partial |
| DEC-25 | Exact private pin/public projection split and no raw storage fields in DTO; provider/viewer behavior remains | D-07/PL-15 | Partial |

G2 downstream is partial: `HANDOFF` supplies exact approved revision, Closed Major refs, and distinct technical/CEO actors for Contracts. Tender award/LOA and Contracts shop approval remain foreign slices. No `BA-D*` story is accepted or Done by this candidate.

## Current limits and interface notes

`validateDesign({ overrideFixture?: object })` is the standalone validator; override is a shallow top-level merge. `deriveTenderReadiness(facts)` returns `{ ready, missing, freezeRefs }`; Tender must re-read and recheck on publication. `deriveApprovedRevisionHandoff(facts, drawingRef)` returns a closed approval summary for Contracts or `null`. `projectDesignEvent(event)` returns a closed browser projection; it is not raw event v2. The internal normalized `DesignCommand` and v2 event retain full FileVersion pins, including opaque object version and checksum. Public `DesignCommandWire` accepts application FileVersion IDs and exact target/version, and requires `revisionId` for drawing decisions plus a nonblank `reason` for CEO rejection. The server resolves source pins, checks the route/target relationship, and computes the input fingerprint including the reason. A rejection reason is recorded in phase-owned decision facts and is not a caller-selected authority or state. No public response or projection includes private storage data.

`ScopeRef.companyId` in the shared workflow shape is treated as record scope in this candidate. It is not proof that the actor belongs to that company. Authority comes from the current actor grant's companyId, active appointment and project party match. Consultant issue and Owner receipt/signoff in one project use distinct legitimate companies; the wrong-company appointment test denies. The exact scope and event attribution membership mapping remain a proposed integration clarification, not an accepted shared change.

The fixture covers one assigned Reviewer. It does not choose multi-reviewer aggregation. SLA calendars/durations, coordination-blocker policy, draft registration transitions, reopening/invalidation after signoff, postpublication unfreeze, appointment-departure lifecycle, actual signature, Autodesk conversion and HTTP/MySQL/outbox behavior remain explicitly outside this contract slice.
