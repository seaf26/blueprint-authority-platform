# Shared contracts

These files define versioned shared vocabulary and labelled synthetic fixtures. The PL-01 inventory does not certify runtime behavior or owner acceptance, and the contracts do not authorise any phase workflow. The current public-contract index is nine OpenAPI documents with 128 aggregate operations; the older eight-document wording was stale.

`coverage/pl-01-source-index.json` is a committed source snapshot of the approved 105-story, 436-criterion, 26-decision, 75-task, 10-gate handoff inventory. `coverage/pl-01-coverage.json` is its conservative requirements-to-evidence map. Its 66 partial criteria cite exact accepted synthetic assertions; 364 are missing, four unresolved, and two outside PL-01 contract scope. Every partial, missing, or unresolved criterion retains a specific gap. Eleven baseline evidence records were refreshed against code revision `4c39660188cd48f154883576839a412b9181bbc8`, with exact schema, fixture, test assertion and API operation pins. The Controlled Evidence record remains pinned to accepted revision `085fb04733caabc55e8a9dd9b52336cb5c4a9d98`; its original test pin is preserved by allowing only one exact-hash additive exact-file stream test. The two criteria citing both old workflow and Controlled Evidence proof retain their legacy criterion-level `evidenceRevision` marker; each evidence record's own revision is authoritative. The 18 Controlled Evidence criterion mappings remain proposed pending Seaf's review of this exact refresh. Broader accepted recovery/hold proof is explicitly awaiting criterion mapping. The validator checks source IDs and text, exact per-evidence revision/artifact/assertion locators, decision-link authority, bounded residual next work, gap ownership, and map drift while explicitly refusing to infer provider/runtime behavior or owner acceptance. `docs/contracts/shared-entity-map.mmd` is a conceptual ownership and reference map with partial definitions, not an implemented database ERD.

`controlled-evidence/v1` is an additive internal contract for immutable project/contract FileVersion metadata, issue-time manifests and exact source/derivative/PDF associations. It composes `workflow-common/v1` `EvidenceRef` and `ScopeRef`; business modules retain lifecycle, issue, approval, signature and field-use ownership. Closed public selectors carry an application file ID, exact file-version ID, action, request kind, registered asset ID and CAD view ID when needed. Synthetic trusted facts use the accepted session/read and actor/grant/appointment contracts with current linked-record action permission; the evaluator returns a closed safe DTO without storage keys, URLs, provider identifiers or internal authorization evidence. This contract does not select storage, Autodesk, access-link, event-recipient or provider protocols. `specs/019-controlled-evidence-contracts/coverage-proposal.md` is explicitly proposed and awaiting owner review; it does not alter the frozen accepted PL-01 evidence catalog.

Foundation compatibility is explicit: `foundation-scope-grant-v1.schema.json` preserves the accepted project-only grant contract at `scope-grant/v1`; `fixture-manifest.schema.json` and `foundation-access.fixture.json` remain on that legacy fixture-only contract. `scope-grant.schema.json` is the single canonical v2 grant contract, used only by `identity-project-fixture.schema.json` and `identity-project-access.fixture.json`.

`scope-grant/v3` is additive and Design-context-only. Its closed vocabulary is `architectural`, `structural`, `mep`, `low-current`, and `civil`; `design-discipline/v1` records Plumbing only as an MEP child/package datum. V3 has no wildcard, Site-trade, child-grant, or inheritance policy. `grant-discipline.fixture.json` and `validate-grant-discipline.mjs` consume one complete current grant plus current principal, role, project, and, for Consultants, effective Design appointment facts. Owner grants require the project's Owner company. An explicit conversion preserves non-restriction fields for a valid Design-only v2 grant containing Architectural and/or Structural; it rejects Mechanical, Electrical, Plumbing, wildcard, mixed, and malformed legacy forms as a whole. It neither migrates data nor changes legacy v2 evaluation.

`access-delegation/v1` is additive. It models named own-company invitations,
external nominations, a supplied explicit Owner role/company/scope delegation
allowlist, scoped grant issue/narrow/revoke commands and a company-capable
domain event. It records the complete 26-role company/function catalogue and
allowed contexts, not a permission catalogue. Invitations create/reuse only one
company membership and no business grant; different-company identities conflict
without being moved. Current target eligibility and consent do not block an
authorised removal. One Consultant company may hold separate Design and
Execution appointments and grants. The evaluator derives command results,
versioned grant changes, reason/scope/time audit records and outbox events from
source facts, then applies grant changes to the accepted v3 Design predicate.
Four standalone HTTP operations cover invitation issue/acceptance, nomination
and scoped grant change. Identical committed-command replay has no selected
HTTP response, and expired actor-administration entitlement has no selected
grant decision; both emit no new effects in this fixture. It does not implement
JWT/SQL transactions, token delivery, protected-administrator approval,
Communications adaptation or runtime concurrency.

`session-protected-admin/v1` is additive and internal. Trusted synthetic adapter
facts bind a public UUID principal through explicit one-to-one person/company
mappings to one versioned session, a purpose-specific validation classification,
an explicitly accepted policy version, and a supplied clock. A policy revision
can keep an older evidence version accepted without silently logging out every
session. The bridge derives the accepted `/me` response from the mapped current
identity at its existing fixture/schema seam, calls the accepted project-read
predicate on current grant/appointment snapshots, and calls the accepted
`deriveCapabilityDecision` with current account, delegation, approver-authority,
fresh-proof, exact-intent and duty-lineage facts. A caller's `fresh`, `approved`,
or duty hint cannot supply these facts. Protected commits re-evaluate current
source versions; completed retries use a separately supplied current disclosure
session and return the stored result without repeating effects or first-execution
proof checks. Supplied trusted logout, reset and containment sources invalidate
only their exact authorised sessions and produce matching audit/outbox/receipt
records. Reset/containment source issuance is not implemented. No public
operation, JWT cryptography, credential login, refresh, cookie/CSRF,
logout-family, approval-issuance, database-race, or production timing policy is
selected. `specs/016-session-protected-admin-contracts/spec.md` contains the
source-linked acceptance matrix and fixture-to-guard mapping.

`company-verification-recovery/v1` is separately additive and company-scoped.
It records distinct company/person/mandate evidence claims with exact protected
source/version/checksum pins, a separately verified destination, case and
evidence fingerprints, and trusted-human verifier/approver independence. A
review records the verifier's authority at review time; decision and first
execution recheck current, exact company/purpose approver and executor authority.
The synthetic evaluator distinguishes creating a uniquely verified
Owner/Consultant/Contractor record from matching a verified existing company,
then proves first-admin activation, same-person recovery, named
replacement, targeted emergency containment and independently approved hold
release. Case, evidence and committed-outcome disclosure require current scoped
permissions. Safe reason codes and closed public schemas keep evidence contents,
credentials and private free text out of audit, events and HTTP responses.
An applied effect, not an invented grant, is projected into the accepted
ordinary-invitation predicate. Completed replay returns a stored outcome only
after disclosure checks; it emits no second mutation. The synthetic CAS helper
checks stale/forged effects but is not SQL locking or runtime concurrency proof.
The fixture's exact initial administration set contains only
`invite-company-user`; this is a bounded capability proof, not a complete
first-administrator entitlement catalogue or a business grant.
Hold facts remain independent of case closure, expiry or overdue review. The
contract states invalidation obligations for Next.js sessions, API refresh and
reset/recovery paths and unsafe pending activations; it implements none of them.
No production staffing, proof source, retention, expiry, response target,
JWT/session or provider values are selected, and company-event Communications
consumption/delivery remains separate.

`first-administrator/v1` is a separate additive profile/case flow. It binds a
closed, versioned profile's company, named recipient, capabilities, delegable
administrative capabilities and exact company/project/tender/contract scopes
through mandate, reviewed material evidence, approval and acceptance,
activation effect, audit/outbox and stored replay. It proves supplied-fact
decisions for company account administration, staff nomination, Owner
organisation registration, Owner project-role delegation, protected
administrative delegation and billing delegation. Scoped role changes use the
accepted access-delegation eligibility decision. No default package or
universal “Company Administrator” role exists. Project content and construction
decisions remain denied unless separately authorised by their own contracts;
record-specific separation of duties still wins. This synthetic slice leaves
live JWT/session, subscription-expiry and detailed protected-change,
appointment/departure/reassignment behaviour unresolved.

`company-event-notification/v1` is an additive internal adapter, not a generic
recipient engine or public transport. It consumes exact committed source effects
from Access Delegation, Company Recovery, First Administrator and
Session/Protected Administration, preserving source type/version/body and
producer-qualified identity while projecting only an allowlisted event type and
notice kind. The committed access-grant and company-access examples enter distinct unresolved
routes because their company notice purpose, recipients and channels are not yet
approved; they create no notice or successful checkpoint. Supplied, versioned
route/recipient/destination facts are
checked independently from historical provenance. A checkpoint identifies the
`company-notification/v1` consumer, producer-qualified event and event version,
source fingerprint, and route ID/version; `processed` means its logical notice
was materialized, not that an external channel delivered. Missing/conflicting
route facts stay recoverable and unacknowledged; a known route can persist while
another required route remains unresolved. Current revocation leaves historical
notices intact while list/count/digest/open and channel retry recheck exact
recipient and purpose facts. Attachments are denied because this slice carries
no file access proof. A held person may receive a minimal
security warning at a supplied verified safe destination without private-case
disclosure or restored authority. Logical notices, route/version checkpoints and
channel attempts are separate; in-app persistence, provider acceptance,
evidenced delivery and uncertainty are not interchangeable. Accepted/delivered
states require separate synthetic evidence bound to the exact attempt. An
uncertain email attempt needs a supplied, exact reconciliation before any retry.
This does not
select recipient matrices, templates, destination-verification workflow,
providers, retry/lease/retention/replay policy, transactions or runtime
authorisation. See `specs/017-company-event-notification-contracts/`.

`audit-event/v1` is an additive PL-06 candidate shape for committed scoped-access
grant issue and revocation events. It requires actor, organisation, role, IP,
server-recorded time, scope, record versions and the recorded decision. Its
synthetic fixture checks the issue-to-revocation version chain. This does not
implement runtime persistence, a public audit-export permission or route,
retention rules, or legal signature behavior; Seaf review remains open. See
`specs/101-shared-audit-event-contracts/`.

The canonical slice models Company, one-company CustomerUser, distinct PlatformPrincipal, Role, Permission, opaque Session reference, Project Owner/creator/version data, and foreign appointment/tender/contract references. A grant always declares an explicit Company, Project, Tender or Contract scope and complete discipline/phase/record-state restrictions. Missing scope is never represented as broad access. Exact record-state codes, lifecycle policy, and settings defaults remain for later contracts; the fixture's Egypt values are examples.

`validate-contracts.mjs` compiles every declared schema and validates both suites. It checks references and derives the fixture's limited read outcomes and visible IDs/counts/source references from complete grants and foreign facts. The two mutation examples are labelled contract-only. It is not a JWT, SQL or production authorization engine, and fixture checks are not proof of runtime enforcement. Fixtures use no real people, company data, credentials, commercial values, or provider data.

`openapi/v1.yaml` now defines the customer-only `GET /api/v1/me`, `GET /api/v1/projects`, and `GET /api/v1/projects/{projectId}` reads beside the retained health endpoint. These are bearer/JWT boundary definitions, not a chosen JWT implementation. All public response schemas are closed and deliberately limited to current-user identity or project references; platform principals receive a generic unsupported response. Project list/detail both derive the same complete `project.read` grant predicate. Optional legacy phase and discipline narrow that predicate; omitted dimensions require the corresponding explicit `ALL_*` restriction. The additive `design_discipline` selector requires `phase=Design`, cannot accompany legacy `discipline`, and is bound into Design cursor context. Record state is an internal server fact and is never an HTTP selector.

`identity-project-api.fixture.json` links synthetic HTTP examples back to the accepted identity/project fixture without tokens. The additive Design fixture supplies separate list/detail examples, including selector errors and a next-page grant revocation. `validate-api-contracts.mjs` invokes the pinned Redocly CLI to create a temporary dereferenced bundle, removes it, validates every documented request parameter and response body against its exact operation/status/media schema, and independently derives visible project IDs from grant, principal, timing, tuple, and state facts. It is still not a live JWT, policy, SQL, lifecycle mapping, or UI test.

The synthetic cursor fixture uses an opaque digest of the current actor, phase, discipline, page size, and last project ID. It tests context binding and ID ordering; it is not an authentication token or a required production cursor encoding. A cursor issued before revocation may continue from its ID marker, but each page filters current grants before returning items or a continuation. Missing or invalid authentication returns `401`; an authenticated customer with no project grants still receives its `/me` identity and an empty project list.

`workflow-common/v1`, `event-envelope/v2`, and `workflow-fixture/v1` are a candidate shared workflow checkpoint for phase owners. The definitions deliberately distinguish record, concurrency, business, settings, grant, and projection versions. `EvidenceRef` carries only immutable FileVersion/file IDs, checksum, and owning business revision: it does not carry a provider token or raw private object key. Commands include exact business/evidence references, expected concurrency, and optional opaque retry facts; actor, grant, and current state remain authoritative fixture facts. The v2 envelope is closed and requires one typed phase payload, so it rejects authentication secrets, sealed financial values, broad recipients, IP/audit values, storage paths, session/grant records, and legal-signature assertions. `event-envelope.schema.json` remains the byte-identical v1 foundation-only contract.

`validate-workflow-common.mjs` is the independently consumable workflow checkpoint interface. It compiles every schema, validates `workflow-foundation.fixture.json`, and derives each transition from supplied synthetic facts rather than trusting its label. It compares complete file/object-version identity, checksum, exact owner revision and scope against pinned issue facts; checks current access before private historical retry disclosure; and checks rollback, stable redelivery identity, and per-consumer progress. It is not a transaction, retry store, worker, authorization engine, storage system, or legal/audit implementation. See `specs/004-workflow-contract-foundations/verification.md` for the interface and required verification.

`system-event-envelope/v1` is a separate, closed Site-produced envelope for
non-human deadline and breach facts. It carries evaluation provenance, exact
source business version/scope/times and causation, without fictional human role
or grant attribution. `communications.fixture.json` consumes the validated Site
fixture and copies its human-v2 example with the complete evidence pin. It holds
recipient-free intents, a supplied synthetic Consultant Site Engineer route and private
named notice, plus unresolved Owner routes that cannot yield a recipient. Current
Site facts and operation time control the modeled access projections; notice
read state does not complete its source action. The persisted notice has a
causal timestamp, and a current grant may retain historical read access after
source completion while the pending prompt is suppressed. The prompt requires
the currently assigned Consultant Site Engineer's `site.ir.claim` capability for this example;
it does not authorize or execute that Site command. Ambiguous active assignments
fail validation. Stable notice/channel/attempt
identities and separate Reporting/Communications checkpoints distinguish in-app
persistence, provider acceptance, delivery evidence, failure and uncertainty.
Malformed/unsupported examples are visible, recoverable and unacknowledged in the
synthetic record. This is not an outbox, delivery provider, timer, permission
engine, recovery store or runtime authorization policy.

The Design, Tender, Contracts, Site, and Payments candidate documents live in
`openapi/phases/` and are deliberately separate public DTO surfaces. Their
browser/HTTP inputs carry application selectors and business inputs only; the
server resolves actor, authority, current state, immutable evidence pins, and
source records. The normalized internal v2 command/event form retains complete
`EvidenceRef` pins (`fileVersionId`, `fileId`, `objectVersionId`, checksum,
scope, and owning business version). It must never be projected as a public
event or stripped to an empty evidence array. Raw object key, bucket, URL, and
token fields are prohibited on public DTOs. This is a proposed engineering
transport boundary for owner review, not a JWT/storage/provider implementation
or approval of new HTTP operations.

`phase-integration.fixture.json` is a linked synthetic lineage with one project
and contract across its downstream records. It applies the verified Design
Architectural freeze result, derives all five source refs and six original
drawing pins, constructs a connected Tender publication snapshot, and runs the
Tender phase validator on it. The validator then reads that snapshot's committed
handoff, acceptance, and issued Penalties document and rejects changed source
versions and pins. The integration fixture supplies a Contracts counterpart,
Site decisions and Payments claims so their refs can be exactly joined. The
standalone Contracts, Site and Payments fixtures remain independently validated
examples with different synthetic IDs; a passing integration check does not
claim they were transacted or consumed literally. Site producer events,
decisions, accepted quantities and original shop/photo evidence are joined to
three Payments claim inputs with explicit Payments-owned prior consumption.
The issued Penalties FileVersion remains owned by `tender.package`; an explicit supplied Penalties
rules-version record maps it to the contract's rule reference. No Penalty Engine
is implemented. See `specs/010-phase-event-integration/` for criterion coverage
and remaining source/runtime gaps.

`openapi/v1.yaml` is the aggregate public description: it retains health,
`/me`, and project reads and references every phase and access-delegation
operation. The integration validator bundles all eight public documents,
checks each standalone path, operation, request and response against the
aggregate, and rejects duplicate operation IDs or public storage pins. The
aggregate contains the accepted prior operations plus four access-delegation and
13 company-verification/recovery operations. Standalone documents remain
separately linted.

Use Node 22 or later, run `npm ci --ignore-scripts --prefix contracts`, then run `npm run lint:openapi --prefix contracts`, `node contracts/scripts/validate-access-delegation.mjs`, `node contracts/scripts/validate-session-protected-admin.mjs`, `node contracts/scripts/validate-workflow-common.mjs`, `node contracts/scripts/validate-contracts.mjs`, `node contracts/scripts/validate-phase-integration.mjs`, and `node --test contracts/scripts/validate-contracts.test.mjs`. The master entrypoints register the shared suite, access delegation, session/protected administration, all five phase suites, and the all-five integration suite; schema discovery is flat and duplicate `$id` values fail. `@redocly/cli` is pinned at `2.69.0` after verifying its Node `>=22.12.0 || >=20.19.0 <21.0.0` metadata against this repository's Node 22 runtime.
