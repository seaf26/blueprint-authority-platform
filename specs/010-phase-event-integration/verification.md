# PL-01 phase event integration — implementation record

## Candidate and provenance

- Integration branch: `codex/pl-01-phase-event-integration`
- Shared base: `72a7f2710337aacad6da0530deb4e76c82d3b1a8`
- Exact merged verified heads: Design `5b9d1c61420ea7d58b8a9438f21d1d953740087a`, Tender
  `94abe82acc5d0123d0eb91dc101974ae58dd9e48`, Contracts
  `92c77c363114a49bcbf6c1b1ac242fbe78ae2ed1`, Site
  `c32b7b46e52abe5ebf2c90e8334427c199c95f6b`, Payments
  `99f026b0f436f342ea634e5ce7fd7d9ac75cd1b1`.

The phase ranges were first cherry-picked with `-x` to retain direct candidate
provenance; non-fast-forward merges of the five exact verified heads then made
all supplied SHAs literal ancestors. This is a local integration candidate only
and is pending fresh independent verification and Seaf review.

## Criterion-to-coverage matrix

| Criterion / protected decision | Schema or fixture binding | Assertion / existing coverage | Status / gap |
| --- | --- | --- | --- |
| G1: all five before Tender | five Design freezes → Tender `freezeRefs` | `validate-phase-integration` exact-set check; Tender suite | Contract proof only |
| Tender → LOA → same-version contract | `loaRef`, `acceptedLoaRef`, signed contract | exact refs and `sameVersionSigned` | Legal signature/runtime absent |
| Penalties source boundary | supplied `rulesVersionRef` → issued FileVersion ID | Tender acceptance evidence/mapping exactness | Penalty Engine not implemented |
| G3 handover with pending programme | three named signers, `programme.state=pending` | Site handover and pending-programme check | No lifecycle engine |
| Field revision and A/B/C/D | Design source, Site inspection array | A/B operative; B warnings; C no automatic NCR; D linked NCR | No Site runtime |
| Payments handoff and quantities | Site-owned original evidence; A=10, B=12, dependent A=3 | evidence pin equality, IPC→QS→RE→Owner check | Payments state/provider absent |
| RE clock / verified bank installments | `clockOrigin=re-certification`; partial/full verified | exact clock/retry and bank checks | No bank verification provider |
| Penalty / ledgers / final account | disputed nonblocking; distinct ledgers; balance due | exact semantic checks | Financial calculations/commercial policy absent |
| Authority and companies | distinct owner/consultant/contractor; effective appointments/grants | wrong company, revoked grant, SoD denial mutations | No JWT/policy/DB enforcement |
| Original evidence ownership | full internal EvidenceRef kept across consumer boundary | source/pin equality and forged source mutation | Storage resolver absent |
| Public/internal transport | public selector DTO, internal v2 full pin | raw object/bucket/URL/token and event-v2 projection rejected | Proposed engineering mapping pending owner review |
| API parity and operation identity | six public OAS documents | Redocly bundle/lint, aggregate unique operation IDs; phase suite examples | Draft/upload and adjacent authoring APIs remain unmodeled |

## HTTP parity boundary

Each phase OAS accepts only its action-specific public selectors and legitimate
business inputs. The server must resolve current actor, scoped grant,
appointment, project/contract relationship, state, exact producer record,
immutable evidence pin, retry identity, and concurrency/version facts. Client
authority, role, company, state, approval, storage locator, or internal event
fields are rejected. No public document is represented as raw event v2.

The modeled core actions are Design sign-off/freeze, Tender publish and award
acceptance, Contracts signing/activation and handover selection, Site IR/grade,
and Payments IPC/QS/RE/Owner decisions. Draft preparation, upload/download,
BOQ authoring, identity/appointment lifecycle, Penalty Engine rules production,
provider callbacks, and adjacent browser workflow are explicitly unmodeled.

## Checks executed

| Command | Actual result |
| --- | --- |
| `node --test contracts/scripts/validate-phase-integration.test.mjs` | 4/4 passed (Node 22.23.2) |
| `node contracts/scripts/validate-contracts.mjs` | all foundation, identity/API, workflow, five phase and integration suites passed |
| `npm run lint:openapi --prefix contracts` | 6 public documents valid; one inherited root-health warning |
| `node contracts/scripts/validate-phase-integration.mjs` | passed |
| `node --test contracts/scripts/validate-contracts.test.mjs` | 185/185 passed (Node 22.23.2) |

The exact executable used for the final cumulative gates was
`/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node` (`v22.23.2`). Redocly
reported one inherited warning on
`GET /api/v1/health` (no 4XX response); the phase documents produced no new
warnings. No dependency or lockfile change was made.

## Explicit non-claims

This fixture validates contract structure and deterministic synthetic examples.
It does not prove database transactions, policies/JWT, outbox, consumer
delivery, provider/bank verification, signatures/legal effect, lifecycle
enforcement, subscriptions, consultant financial ledgers, or full user-story
completion. No unresolved legal/commercial/lifecycle choice has been silently
defaulted.
