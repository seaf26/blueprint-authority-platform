# PL-01 phase event integration — implementation record

## Candidate and provenance

Historical approval: Seaf accepted the overnight artifact at
`36baf9bec1afb432561c8454ae37677a597979d4` on 2026-10-23. The evidence below is
preserved as the accepted integration record; it does not complete PL-01. The next
work is the independently reviewable system-event/Communications slice, not another
verification of this already accepted candidate.

- Integration branch: `codex/pl-01-phase-event-integration`
- Shared base: `72a7f2710337aacad6da0530deb4e76c82d3b1a8`
- Exact merged verified heads: Design `5b9d1c61420ea7d58b8a9438f21d1d953740087a`, Tender
  `c9bcdf916d41af18b92e6861abdc7b3a0dfdab6b`, Contracts
  `402684976da681b8500fedbae2eaefa180e15b3c`, Site
  `c32b7b46e52abe5ebf2c90e8334427c199c95f6b`, Payments
  `99f026b0f436f342ea634e5ce7fd7d9ac75cd1b1`.

The phase ranges were first cherry-picked with `-x` to retain direct candidate
provenance; non-fast-forward merges of the five original verified heads then made
those SHAs literal ancestors. The later Tender and Contracts independently checked
corrections were also merged by exact SHA. This is a local integration candidate
only, pending Seaf review.

## Criterion-to-coverage matrix

| Criterion / protected decision | Schema or fixture binding | Assertion / existing coverage | Status / gap |
| --- | --- | --- | --- |
| G1: all five before Tender | post-freeze Design output → five Tender refs and six original drawing pins | `post-freeze Design output supplies all six original revisions to the connected Tender publication`; connected Tender suite | Contract proof only |
| Tender → LOA → same-version contract | actual committed Tender handoff, acceptance evidence, exact-value contract counterpart and two versioned signatures | `integration binds actual Tender producer facts rather than a green handoff summary` | Legal signature/runtime absent |
| Penalties source boundary | supplied Penalties rules record/version → original issued FileVersion | missing/wrong mapping mutations | Penalty Engine not implemented |
| G3 handover with pending programme | three named signers, `programme.state=pending` | Site handover and pending-programme check | No lifecycle engine |
| Field revision and A/B/C/D | exact Design source, contract field register, Site decision/quantity/event records | A/B operative; B conditions; C no automatic NCR; D linked NCR | No Site runtime |
| Payments handoff and quantities | original shop and Consultant photo pins; exact decision/quantity refs; A=10, B=12, dependent A=3 | `Site outputs are consumed by exact Payments selectors, quantity state, conditions and original evidence` | Payments state/provider absent |
| RE clock / verified bank installments | `clockOrigin=re-certification`; partial/full verified | exact clock/retry and bank checks | No bank verification provider |
| Penalty / ledgers / final account | disputed nonblocking; distinct ledgers; balance due | exact semantic checks | Financial calculations/commercial policy absent |
| Authority and companies | distinct home companies, project Owner, contract Contractor, effective Consultant appointment and actor/grant equality | wrong member company, revoked grant, expired appointment and SoD denial mutations | No JWT/policy/DB enforcement |
| Original evidence ownership | full internal EvidenceRef kept across consumer boundary | source/pin equality and forged source mutation | Storage resolver absent |
| Public/internal transport | public selector DTO, internal v2 full pin | raw object/bucket/URL/token and event-v2 projection rejected | Proposed engineering mapping pending owner review |
| API parity and operation identity | aggregate plus five standalone phase OAS documents | Redocly bundle/lint, missing/duplicate aggregate operation mutation, phase suite examples | Upload and adjacent authoring APIs remain unmodeled |

## Individual acceptance criteria and named checks

The status below is for contract and synthetic-fixture evidence only: **M** means
the named guard is modeled, **P** means only part of the criterion is modeled,
and **U** means no executable criterion check. The task/gate column names the
existing backlog owner; no row marks a story or gate complete. The phase
verification files under `specs/005`–`009` hold the adjacent criteria.

| Exact source criterion | Named executable assertion | Existing task/gate | Status and remaining requirement |
| --- | --- | --- | --- |
| BA-D14 AC1 | Design `all five distinct frozen and approved discipline facts are needed for tender readiness`; Tender `publication derives denial for four, duplicate, mismatched, or stale freezes`; integration `post-freeze Design output supplies all six original revisions to the connected Tender publication` | D-05/T-01, G1 | M for five-gate fact and connected source parity. |
| BA-D14 AC2 | Tender `publication derives denial for four, duplicate, mismatched, or stale freezes` | D-05/T-01, G1 | M for section and full package; no live commit. |
| BA-D14 AC3 | Tender `BA-D14 AC3: publication blockers name each missing or blocked discipline and drawing condition` | D-05/T-01, G1 | P: proposed blocker response only. |
| BA-D14 AC4 | Design `all five distinct frozen and approved discipline facts are needed for tender readiness`; integration `integration refuses broken producer, scope, company, version, authority, and evidence bindings` | D-05/T-01, G1 | P: re-freeze/republication transaction absent. |
| BA-T01 AC1 | Tender `BA-D14/T01/T02: publication pins required tender documents and five original Design drawing issues`; integration `post-freeze Design output supplies all six original revisions to the connected Tender publication` | T-01, G1 | M for all six original Design revision pins; live publication absent. |
| BA-T01 AC2 | Tender `publication derives denial for four, duplicate, mismatched, or stale freezes`; integration `the joined all-five phase lineage validates` | T-01, G1 | M as fixture gate; transaction absent. |
| BA-T16 AC1 | Tender `BA-T16/SUB04: selected Director acceptance binds issued LOA and private Contracts handoff`; integration `integration binds actual Tender producer facts rather than a green handoff summary` | T-06/M-01, G2 | M for exact accepted source; legal acceptance/runtime absent. |
| BA-T16 AC4 | Tender `BA-T16/SUB04: selected Director acceptance binds issued LOA and private Contracts handoff` | T-06, G2 | M for wrong actor/company/version denial. |
| BA-M01.1 | Contracts `contracts phase requires exact inherited award facts or an explicitly reviewed difference`; integration `integration binds actual Tender producer facts rather than a green handoff summary` | M-01, G2 | P: integrated contract is a supplied counterpart, not persisted creation. |
| BA-M01.3 | Contracts `contracts phase requires exact inherited award facts or an explicitly reviewed difference` | M-01, G2 | M for missing/declined LOA denial. |
| BA-M02.2 | Contracts `contracts phase refuses a wrong-company or stale same-version signer`; integration `integration refuses broken producer, scope, company, version, authority, and evidence bindings` | M-01, G3 | P: signature method/legal effect absent. |
| BA-M02.3 | Contracts `contracts phase refuses a wrong-company or stale same-version signer` | M-01, G3 | M for stale/mixed version denial. |
| BA-M03.1 | Contracts `contracts phase binds appointment, shop revision, handover revision and controlled files`; integration `integration refuses broken producer, scope, company, version, authority, and evidence bindings` | M-01, G3 | P: effective supplied appointment; lifecycle command absent. |
| BA-M11.2 | Contracts `site activation requires the exact authoritative handover selector and signatures`; Site `completed handover unlocks Site while the programme baseline remains pending` | M-05, G3 | M as supplied-source guard; no signature service. |
| BA-M11.3 | Contracts `site activation requires the exact authoritative handover selector and signatures` | M-05, G3 | P: denied; named missing-party response absent. |
| BA-M11.4 | Contracts `site activation requires the exact authoritative handover selector and signatures` | M-05, G3 | M for required revised selector; no handover write API. |
| BA-M12.2 | Contracts `site activation requires the exact authoritative handover selector and signatures`; integration `the joined all-five phase lineage validates` | M-05, G3 | M for pending-programme contract guard. |
| BA-E01 AC1 | Site `IR intake fails closed on missing handover party, wrong contract, ineligible drawing, revoked grant, and missing assignment` | E-01, G3 | P: request/assignment model; runtime intake absent. |
| BA-E04 AC1 | Site `Grade B open condition and accepted quantities derive from distinct source decisions`; integration `Site outputs are consumed by exact Payments selectors, quantity state, conditions and original evidence` | E-02/F-01, G4 | M for A quantity source; persistence absent. |
| BA-E05 AC1 | Site `Grade B open condition and accepted quantities derive from distinct source decisions`; integration `Site outputs are consumed by exact Payments selectors, quantity state, conditions and original evidence` | E-02/F-01, G4 | P: structured B condition carried; rendered work/IPC view absent. |
| BA-E06 AC3 | Site `grade C preserves the original decision and creates no NCR`; integration `integration protects programme, inspection, payment, closeout, retry and transport decisions` | E-03, G4 | M for no automatic NCR. |
| BA-E07 AC1 | Site `grade D retry is idempotent and cannot duplicate its linked NCR` | E-03, G4 | P: linked NCR and retry; transaction absent. |
| BA-F01 AC1 | Payments `accepted payments/closeout supplied-facts fixture validates`; integration `Site outputs are consumed by exact Payments selectors, quantity state, conditions and original evidence` | F-01, G4 | P: exact refs, quantity, unit and original evidence; period/rate/value line absent. |
| BA-F01 AC2 | Payments `Grade C/D, rival-contract and consumed IR quantity cannot support an IPC` | F-01, G4 | P: denial source modeled; safe UI explanation absent. |
| BA-F01 AC3 | Payments `accepted payments/closeout supplied-facts fixture validates`; integration `Site outputs are consumed by exact Payments selectors, quantity state, conditions and original evidence` | F-01, G4 | P: B condition output, no rendered line view. |
| BA-F02 AC3 | Payments `Grade C/D, rival-contract and consumed IR quantity cannot support an IPC`; integration `Site outputs are consumed by exact Payments selectors, quantity state, conditions and original evidence` | F-01, G4 | M for Payments-owned consumed-quantity guard. |
| BA-F07 AC2 | Payments `the first RE certification keeps the clock origin across an identical retry` | F-02, G5 | M for clock/retry identity; due-date calculation absent. |
| BA-F08 AC4 | Payments `closeout and penalty checks protect once-only and separate-ledger invariants` | F-03/P-07, G5 | P: held/disputed excluded; net calculation absent. |
| BA-F09 AC2 | Payments `payment results derive from verified distinct installments and never receipt or instruction alone` | F-03, G5 | M synthetic partial/full status; bank provider absent. |
| BA-F09 AC3 | Payments `payment results derive from verified distinct installments and never receipt or instruction alone` | F-03, G5 | M for unverified/duplicate/wrong/excess denial. |
| BA-F14 AC3 | Payments `sequence, exact versions, grants and separation of duties fail closed` | F-07, G6 | M for same-version CEO/Director guard; signature service absent. |
| BA-F14 AC5 | Payments `closeout and penalty checks protect once-only and separate-ledger invariants` | F-07, G6 | P: Agreed remains due, verified settlement/adjustment runtime absent. |
| BA-PEN08 AC2 | Payments `closeout and penalty checks protect once-only and separate-ledger invariants` | P-07/F-03, G5 | M for pending/disputed/Consultant exclusion; no Penalty Engine. |

P-01/T-01/M-01 still require an authoritative Penalties rules-version record mapped
to the exact issued `tender.package` FileVersion. The Tender fixture produces the
issued document; it does not produce the Penalties record. The integration
fixture supplies the mapping and denies a mismatched package, file pin or rule
reference. P-02–P-06 penalty derivation and owner decision are upstream work.

## HTTP parity boundary


Each phase OAS accepts only its action-specific public selectors and legitimate
business inputs. The server must resolve current actor, scoped grant,
appointment, project/contract relationship, state, exact producer record,
immutable evidence pin, retry identity, and concurrency/version facts. Client
authority, role, company, state, approval, storage locator, or internal event
fields are rejected. No public document is represented as raw event v2.

The modeled core actions are Design sign-off/freeze, Tender publish and award
acceptance, Contracts draft creation/signing/activation and handover selection,
Site IR/grade, and Payments IPC/QS/RE/Owner decisions. Upload/download, BOQ
authoring, identity/appointment lifecycle, Penalty Engine rules production,
provider callbacks, and adjacent browser workflow are explicitly unmodeled.

## Checks executed

| Command | Actual result |
| --- | --- |
| `node --test contracts/scripts/validate-phase-integration.test.mjs` | 8/8 passed (Node 22.23.2) |
| `node contracts/scripts/validate-contracts.mjs` | all foundation, identity/API, workflow, five phase and integration suites passed |
| `npm run lint:openapi --prefix contracts` | 6 public documents valid; one inherited root-health warning |
| `node contracts/scripts/validate-phase-integration.mjs` | passed |
| `node --test contracts/scripts/validate-contracts.test.mjs` | 196/196 passed (Node 22.23.2) |

The exact executable used for the final cumulative gates was
`/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node` (`v22.23.2`). Redocly
reported one inherited warning on
`GET /api/v1/health` (no 4XX response); the phase documents produced no new
warnings. No dependency or lockfile change was made.

## 2026-10-27 aggregate Site API registration follow-up (local evidence; owner review open)

- Added aggregate references for the already-defined Site RFI source/routing/history and attachment/answer operations, plus the manual NCR list, raise, response/review, and exact evidence endpoints. This fixes path/operation omissions without altering the accepted phase contracts or evidence pins.
- `node --test scripts/validate-phase-integration.test.mjs`: `9/9` passed (Node 22.23.2). Includes the Paymob callback's explicit no-Bearer security rule and aggregate operation-count parity. `npm run lint:openapi`: all 9 public documents passed. `git diff --check` passed.
- Contract suite still reports stale EV-TENDER and EV-SITE accepted artifact pins; do not refresh them without owner review. Runtime implementation, owner acceptance, merge, and deployment remain separate and open.

## 2026-10-27 Paymob callback aggregate registration correction

- The root OpenAPI document contains a public Paymob HMAC callback. The integration validator now requires this exact callback to declare `security: []`; all other protected operations still require `BearerAuth`. The aggregate expected-operation count includes the callback.
- Contracts CI now executes `validate-phase-integration.test.mjs`, keeping these checks in the required gate.
- `node --test contracts/scripts/validate-phase-integration.test.mjs`: `9/9` passed. Full `npm test`: `403` tests, `400` passed, `3` failed. `node scripts/validate-contracts.mjs` now reports only the 15 pre-existing PL-01 EV-TENDER/EV-CONTRACTS/EV-SITE accepted-pin and API-operation coverage mismatches. Those pins were not changed.

## Explicit non-claims

This fixture validates contract structure and deterministic synthetic examples.
It does not prove database transactions, policies/JWT, outbox, consumer
delivery, provider/bank verification, signatures/legal effect, lifecycle
enforcement, subscriptions, consultant financial ledgers, or full user-story
completion. No unresolved legal/commercial/lifecycle choice has been silently
defaulted.

## Current cumulative CI result — 2026-10-27

- Contracts CI test command completed: `383` tests, `381` passed, `2` failed in PL-01 coverage inventory assertions. The authoritative coverage command reports 15 current EV-TENDER/EV-CONTRACTS/EV-SITE pin and locator mismatches; the accepted pins remain unchanged.
- The Contracts phase and Payments/closeout validators are now registered and pass through `validate-phase-integration.mjs`. This does not clear the separate accepted-evidence review gate or prove runtime implementation.

## P-01 penalty-rules provenance boundary checkpoint — 2026-11-09

- **Task:** P-01 provenance-only slice; this is not P-01 completion. **Revision:**
  `5470a1d` on the shared dirty worktree. **Owned files:** the phase-integration
  fixture/schema/validator regression, the new Penalties read-only DTO/resolver,
  and Tender's published provenance DTO/interface.
- The integration schema now admits only a versioned `penalty-rules` record mapped
  to the exact `tender.package` business version and immutable issued evidence
  (`fileVersionId`, `fileId`, `objectVersionId`, SHA-256, scope, and owning
  business version). Mapping and supplied-record objects reject extra fields, so
  formulas, rates, thresholds, money, approvals, and payment state are absent by
  construction. Missing or malformed source facts resolve as `unavailable`.
- `ResolvePenaltyRulesProvenance` is read-only and fail-closed. It accepts only
  a Tender package identifier, derives the Penalties rule record and business
  version from exactly one immutable Penalties-owned provenance-source row, and
  returns it only when every Tender FileVersion/ownership pin matches Tender's
  published DTO. No rule is activated and no module table is written by this
  resolver.
- Penalties owns `penalty_rule_version_provenance_sources`: version metadata
  only, with update/delete rejection triggers. Its internal reader returns
  `null` for no source, duplicate source rows, or malformed source metadata;
  Tender remains the sole owner of its optional issued-package pin reader.
- **Focused checks:** Node 22 `node --test --test-name-pattern='penalty-rule
  provenance' scripts/validate-phase-integration.test.mjs` passed `2/2`; PHP
  `php artisan test tests/Unit/Penalties/PenaltyRulesProvenanceResolverTest.php
  tests/Unit/Tender/EloquentIssuedTenderPenaltyRulesProvenanceReaderTest.php`
  passed `5/5` with `28` assertions; targeted Pint, PHP lint, and
  `git diff --check` passed for the owned files.
- **2026-11-09 source follow-up checks:** `php artisan test
  tests/Unit/Penalties/PenaltyRulesProvenanceResolverTest.php
  tests/Unit/Penalties/EloquentPenaltyRulesVersionProvenanceSourceTest.php
  tests/Unit/Tender/EloquentIssuedTenderPenaltyRulesProvenanceReaderTest.php`
  passed `9/9` with `39` assertions (including the real SQLite migration's
  update/delete rejection). Targeted `vendor/bin/pint --test`, `vendor/bin/phpstan
  analyse --memory-limit=1G`, `php artisan about`, and `git diff --check` also
  passed for the owned API files. P-01 remains open.
- A later shared-worktree recheck of the broad phase-integration suite is blocked
  by an unrelated aggregate OpenAPI omission: `GET
  /api/v1/contracts/{contractId}/field-documents/history` is present in the
  Contracts-phase document but absent from the aggregate (`222` where `223`
  operations are expected). This slice did not edit either OpenAPI document; do
  not treat the focused provenance checks as a green broad integration gate.
- **Open dependency:** the Penalties source has no registration command, route,
  actor authority, duty separation, or lifecycle policy because none is approved;
  consequently no runtime path creates source rows. Current Tender runtime
  publication also constructs only BOQ, conditions, specifications, and drawing
  pins; it does not emit an issued `penaltyRules` pin. Tender exposes a read-only
  internal port which returns exact facts only when such a pin exists, otherwise
  `null`; the resolver must therefore remain unavailable in runtime until both a
  separately authorized Penalties source-registration policy and Tender
  publication contract supply exact immutable sources. P-02–P-06 rule
  interpretation, charge calculation, decisions, ledgers, reservations, IPC
  deductions, settlement, Tender award/LOA, and contract activation remain out
  of scope.
