# PL-01 system events and scoped Communications — lean specification

## Brief and boundary

Task PL-01 covers a bounded part of BA-C05 AC1–7 and BA-E08 AC1/3. This slice
adds a closed `system-event-envelope/v1` beside the unchanged human
`event-envelope/v2`. It supplies synthetic routing, intents, private notices,
channel outcomes and source-derived fixture checks. It is not a worker, API, UI,
provider, timer, appointment lifecycle, JWT implementation or full PL-01 result.

The validated Site fixture owns IR deadlines, escalation, breach and Consultant
responsibility. The Communications fixture references those exact records and
never calculates a contractual deadline. `site-contract` is the typed system
producer; Communications consumes its event. The human-v2 example is the exact
accepted Site producer event, including its evidence pin.

## Contract encoding for review

- System events have stable IDs, source business versions, exact project/company/
  contract scope, source occurrence and recording times, Site evaluation identity
  and causation. They cannot carry a fictional human actor, grant or role.
- Accepted human v2 and system v1 are validated separately. Synthetic rejected
  envelope records show unsupported and malformed forms as operator-visible,
  recoverable and unacknowledged. This does not implement a recovery store.
- Intents contain event, purpose, versioned supplied route, exact source/IR,
  optional display action and source supplied due/age context. The event carries
  the exact submission and due facts. Intents carry no
  named recipient. The display action `review-overdue-ir` does not grant a Site
  command or decide reassignment authority.
- The supplied overdue route produces one current notice to the exact assigned
  Consultant Site Engineer, cross-company from the Contractor. Contractor
  submission creates an open task and the first eligible engineer claim assigns
  the visit. The synthetic notice uses in-app/email channels. Separate Owner
  intents for overdue and breach remain `routing-unresolved`; they produce no
  recipient or successful Communications checkpoint. No canonical Owner role or
  channel has been selected.
- A logical notice ID is the event + purpose + recipient tuple. Channel IDs are
  per notice/channel and attempt IDs add an attempt number. A failed external
  attempt can be retried without another in-app notice. Uncertain acceptance
  remains distinct from provider acceptance and evidenced delivery.
- The validated producer Site snapshot proves initial provenance. Supplied
  current Site facts and operation times independently govern send, open, list,
  count, digest and attachment projections. Complete alternative grants are
  evaluated independently. A notice has a persistence time after its recorded
  event; access before that time is denied. The assigned Consultant Site Engineer notice example
  is evaluated at 10:30, within Site's supplied 10:00–13:00 window; the later
  breach event is a separate scenario in this synthetic fixture. A read notice
  does not complete the Site action. Completion, reassignment, expiry of the
  supplied window or loss of the relevant current Site permission suppresses an
  obsolete pending prompt. Current source/history access can still expose the
  persisted notice after completion when a valid grant covers the new state;
  former participant access is not inferred. Ambiguous active assignments fail
  validation rather than selecting one inspector.

## Criterion coverage

| Criterion | Synthetic contract evidence | Status |
| --- | --- | --- |
| BA-C05 AC1 | Versioned assigned Consultant Site Engineer route and configured test channels; Owner routes remain unresolved | Partial |
| BA-C05 AC2 | Exact overdue IR, submission/due times, display action and source-linked open projection | Partial |
| BA-C05 AC3 | Current completion/reassignment/window/permission suppresses prior pending action while valid current source access can retain history; exact assigned engineer is checked | Partial |
| BA-C05 AC4 | Source-filtered notice IDs, source refs, count and digest; no text/template or HTTP response | Partial |
| BA-C05 AC5 | Stable event/progress vocabulary only; no atomic outbox or rollback test | Uncovered |
| BA-C05 AC6 | One logical in-app notice, numbered channel retry, failed/uncertain/accepted/delivered states | Partial |
| BA-C05 AC7 | Current scope at modeled send/open and empty denied attachment projection; no live retrieval/race | Partial |

## PL-16 Design CEO drawing decisions — 2026-11-13

The exact CEO approve/reject transaction now persists one project notification
for the original drawing-revision submitter. It stores the committed decision
event ID, exact project/revision/business version, recipient, and dedupe key.
The resolver rechecks the immutable decision result, revision/submission/FileVersion
binding, active original submitter account/company, and current Design read
authority for the exact discipline. The projection contains a fixed approved or
rejected code and the same-project exact revision-history anchor; it excludes
decision reasons, file details, and provider data. EN/AR inbox labels and API/Web
regression sources cover approval, rejection, exact event targeting, and grant
revocation. No tests, contract validation, lint, typecheck, build, or browser
walkthrough were run; include them in the coordinated bulk pass. D-05, PL-16,
and W-05 remain open.
| BA-E08 AC1 | Site on-time/overdue binding and assigned Consultant Site Engineer notice; required Owner delivery unresolved | Partial |
| BA-E08 AC3 | Site breach and Consultant responsibility bound; required Owner delivery unresolved | Partial |

## Remaining decisions and runtime limits

Owner role/channel selection, production routing matrix and templates, reminder
timing, provider semantics, retry/backoff/leases, retention, replay authority and
live attachment access remain open. This contract does not prove MySQL atomicity,
rollback silence, concurrent claims, real provider delivery or formal action
execution. The separate Design discipline vocabulary gap does not change the
accepted grant schema in this slice; these Site examples use Structural scope.

## PL-16 coding checkpoint — 2026-11-09

The runtime now accepts only an explicit `communications.in-app.requested` v1
outbox event for generic in-app materialization. It does not consume unrelated
workflow events. A valid intent binds recipient, exact project/contract and
contract business version, exact source reference, current required permission,
appointment requirement, discipline, and record state. Delivery resolves the
recipient's current active account and scoped grant against the current active
Site Contract before materializing a Site inbox row; loss of authority is
persisted as a suppressed delivery attempt. Existing Site inbox list/open/read
paths independently recheck current scope and permission.

Each terminal delivery outcome is recorded in a database-only attempt ledger and
the Foundation consumer inbox deduplicates repeated event delivery. Invalid
intents fail closed with an observable attempt and no recipient row. Relay
backoff remains the observable retry state for unexpected consumer failures.
No provider, email channel, or worker execution was added. The internal relay
is scheduled separately. Focused
regression source covers durable event handling, fail-closed attempt recording,
and duplicate event suppression; rollback/retry/revocation integration coverage
remains deferred to the coordinated bulk pass.

### PL-16 source-binding follow-up

Generic Site notices persist the resolved source record type, ID and business
version. The inbox supports exact source checks for RFI records, meeting actions,
inspection requests/reassignments, Grade D decisions and responses, manual NCR
responses/deadlines, drawing reviews, and Grade disputes. List, open/read and
bulk-read re-resolve the current source, expected state and recipient relationship
before exposing or mutating a notice. RFI assignments bind to the latest exact
route recipient; RFI answers bind to the original submitter. Inspection claim
notices require the current `execution-site-engineer` role, and a reassignment
notice also binds to its exact current claimant. Grade D response and manual NCR
deadline notices require their source-approved recipient roles; a Grade D
response alert is addressed only to the account that issued its NCR. All such
notices fail closed for stale, guessed, wrong-recipient or unsupported sources;
the source tuple is not returned in the inbox projection. Existing direct Site
notices with a completely absent tuple retain their current scoped-permission,
appointment and record-state checks; partial tuples are not legacy and fail
closed.

The generic notification materializer applies the same source checks before it
creates an inbox row. RFI assignment intents require the exact latest route
recipient, current appointment, and one of the two roles allowed by the routing
command. RFI answer intents require an issued answer and the original submitting
account. Meeting-action completion intents require the exact account that issued
the referenced meeting minutes, even if another account has a valid Contract
scoped `site.meeting.read` grant. A correctly scoped but unrelated recipient is
recorded as suppressed; it does not receive a duplicate or new notification row.

### PL-16 RFI assignment producer checkpoint

Site RFI assignment now writes one explicit `communications.in-app.requested` v1
outbox intent in the same transaction as its existing route, audit, transition
outbox entry and direct Site notice. The intent carries the assignment event ID
as its logical source-event key plus the exact routed RFI/source version,
current Contract version, recipient, current permission/appointment facts,
discipline, state, category, target and title. The direct notice stores the same
exact RFI source tuple and uses that source-event key, so relay materialization
collapses into the existing one-recipient logical notice via its deterministic
dedupe key. No relay, provider, email or scheduler is invoked by assignment.

### PL-16 Design transmittal reviewer notice boundary — 2026-11-12

The Design receipt/assignment transaction persists the receipt, selected
reviewer assignments, and Design transition event atomically. The existing
PL-16 Site runtime cannot safely serve this project-scoped notice:
`communications.in-app.requested` v1 and
`MaterializeInAppNotification` accept only Site source types and require an
active Site Contract; `site_notifications` and its list/read paths are
contract-scoped and validate Site permissions/roles. A Design Owner Technical
Reviewer is authorized by current `design.workspace.read` project authority,
which is not equivalent to a Site grant or appointment. Writing a Site row
would therefore either be undiscoverable or require broadening Site's current
authority and source contracts.

**Implemented prerequisite and producer:** added a generic project notification
store and read/open API backed by a module-owned resolver registry. The Design
resolver accepts only the fixed transmittal-assignment source, and returns a
static code plus a safe internal review target. Receipt, assignments, transition
event, and one deduplicated intent per reviewer are committed in the same
transaction. Listing and opening re-resolve the current account, exact
Owner Technical Reviewer `design.workspace.read` project grant, received
assignment, and transmittal business version. The Design review page renders
the code with localized English/Arabic copy at
`apps/web/src/app/(main)/dashboard/projects/[projectId]/design/review/page.tsx`.
Opening remains a side-effect-free GET. Explicit per-item and mark-all POST
commands revalidate current recipient authority and source state before writing
read state; the same-origin web boundary also requires a trusted Origin and
CSRF token. No authored content, file references, or provider delivery are
included.

**Regression source:** `apps/api/tests/Feature/Design/DesignTransmittalTest.php`
covers atomic notice binding, dedupe on command replay, safe code/target
fields, side-effect-free open behavior, and suppression after reviewer grant
loss. The source remains unexecuted for the coordinated bulk pass.

**Verification:** no tests, lint, typecheck, build, OpenAPI validation, or
browser check was run, per instruction. PL-16 remains open pending the
coordinated bulk pass and review.

### PL-16 RFI answer producer checkpoint

Answering an RFI now writes the same explicit `communications.in-app.requested`
v1 intent in the answer transaction as its immutable answer, RFI state change,
command, audit, workflow transition outbox event and immediate Site inbox row.
The intent and direct notice share the answer transition event ID as the logical
source-event key, so later relay materialization deduplicates to one notice for
the original submitting Contractor account. Both bind the exact answered
`site.rfi` version, Project, Contract and Contract business version; the current
recipient gate is `site.rfi.read` in the answered state with the RFI discipline
and no execution appointment. The payload contains only the static existing
notification copy and safe target—not answer text, attachment contents, file
metadata, email, or provider instructions. Delivery still re-resolves current
source/contract/account/grant authority fail-closed; worker, relay scheduling,
email and provider activation remain disabled. Regression source is unrun and
asserts the exact intent, source-key dedupe, and absence of answer text.

### PL-16 Site RFI answer Project Notifications

The committed `site.rfi.answer` transition now also writes a strict
`communications.project-notification.requested` v1 intent in the same
transaction. Its source-event ID is the exact answer transition event; its
source tuple is the resulting Site RFI ID/version; and its recipient is the
original submitting Contractor account. The intent carries only project,
Contract, recipient, source tuple, and source-event identifiers.

The Site consumer verifies the delivery event shape and same-scope committed
transition, then uses the transactional workflow inbox and the Project
Notifications source resolver before materializing. Materialization and later
list/open/read projections recheck the active recipient identity, original
submitter relation, current active Site Contract/version, Contractor award
scope, exact issued answer/transition, and current Contract-scoped
`site.rfi.read` grant for the RFI discipline in `answered` state. The inbox
access resolver permits this exact current Contractor workflow authority even
when general project-read access is absent. A stale or revoked recipient is
suppressed from materialization or hidden at read time; retries deduplicate by
consumer event receipt and source-event/recipient key.

The Project Notifications projection contains only the fixed
`site-rfi-answer-issued` code, event timestamp, read state, and a safe Site RFI
history destination. It excludes answer text, evidence, mutable reasons, and
other Contractor data. The Site command center filters its Project
Notifications panel to this code and disables project-wide mark-all there.
Deferred regressions are in `SiteRfiTest` and
`project-notification-read-controls.test.mjs`. The API source covers retry
deduplication, stale grant suppression at materialization/list/open/read, and
inactive recipient identity suppression at list/open/read while preserving
unread state. Scoped `git diff --check` passed
for modified tracked files; no tests or other executable checks have run.
Email, external providers, relay activation, and RFI business rules are
unchanged.

### PL-16 meeting-action completion producer checkpoint

Completing a Site meeting action now emits a typed `communications.in-app.requested`
v1 intent in the same transaction as the completion record, command, audit,
workflow transition and immediate notification to the minutes issuer. The intent
and immediate row share the transition event ID as their logical source-event
key, pin the exact completed `site-meeting-action` and meeting-minutes versions,
and bind the exact Project, Contract and Contract version. The recipient must
retain `site.meeting.read` authority; the intent carries only the static existing
completion title and safe minutes target, never action title, meeting text,
completion evidence, attachment data or provider instructions. Materialization
and inbox read re-resolve the completed action and its exact minutes/Contract
chain, suppressing stale, mismatched or unauthorized intents. The internal relay
is scheduled; email and provider activation remain disabled. Source regression is unrun and
covers exact intent binding, one logical direct/relay notice and absent evidence
data.

### PL-16 Grade D NCR response producer checkpoint

A Contractor Grade D NCR response now writes an explicit
`communications.in-app.requested` v1 intent in the same transaction as the
immutable response, command, audit, workflow transition and existing direct
notice to the original issuing Consultant/RE. The response transition event ID
is the shared logical source-event key, with the exact immutable
`site.ncr-response` source and a separately pinned parent NCR version, Project,
Contract and Contract business version. The recipient remains subject to the
existing `site.ir.grade-d` execution-appointment, discipline and rejected-state
grant; materialization and inbox visibility re-resolve the response, parent NCR
and linked rejected inspection before allowing it. The intent contains only the
static existing title and safe inspection target—never response/action text,
evidence identifiers or contents, payment eligibility, email or provider data.
Stale, guessed, mismatched or no-longer-authorized records fail closed. The
internal relay is scheduled; email and provider activation remain disabled;
source regression is unrun and
asserts exact binding, direct/relay dedupe and sensitive-data exclusion.

### PL-16 Grade D NCR creation recipient checkpoint

A committed Grade D decision now writes one typed `communications.in-app.requested`
v1 intent per currently authorized, source-bound recipient in the same database
transaction as the immutable decision, linked NCR, command receipt, audit and
Grade D workflow transition. The RE recipient is the designated Resident Engineer
(`created_by_customer_account_id` in the Contracts-owned current handover source);
the separate grading Site Engineer
remains only the immutable decision actor. The Contractor Site Manager and Owner
Project Manager are likewise exact current handover designations. Each intent shares the transition event
ID as its logical source-event key and pins the Grade D decision, linked NCR,
Project, Contract and Contract version. Duplicate recipient accounts collapse to
one intent. Missing designation, inactive account, wrong company, stale handover,
lost scope/discipline/role grant, or lost RE appointment suppresses only that
recipient—no account is guessed and the Grade D outcome itself is unchanged.

Materialization and notification reads re-resolve the decision → NCR → rejected
inspection chain, the latest Grade D NCR decision, and the current handover
designation before applying the exact `site.ncr.read` grant. A missing latest
decision is valid; an inconsistent lookup or a latest `closed` decision suppresses
materialization and hides any existing inbox row. The intent is limited to static title, safe inspection
target and role/authority facts; it excludes NCR reason, evidence, response,
payment, email and provider data. The scheduled relay is internal-only; it does
not enable email or provider workers. The API title remains the static English
source value; the command center maps only this recognized system title to the
existing EN/AR dashboard copy at render time, while unrecognized/authored titles
retain their source text and natural direction. Regression sources are deferred.

### PL-16 meeting-action materialization key and role-filter refinement

The MySQL-backed consumer must treat JSON object key order as non-semantic while
still requiring exact key sets for source, minutes and NCR references. An empty
candidate-role list means the permission is not restricted to a named role; it
must be passed to `ScopedAccessPolicy` as an unrestricted role filter, while
current permission, account, contract, assignment and exact-source checks remain
mandatory. The synthetic meeting-action regression now covers a forged recipient
being suppressed and a persisted, correctly scoped completion intent being
materialized without creating a duplicate notice. Regression source was added;
the coordinated API/MySQL pass is still pending, so PL-16 remains open.

### PL-16 Design concept decision notices — 2026-11-12

Concept approval and return decisions now emit a project notification for the
exact original submitting account in the same transaction as the immutable
decision and transition event. The source resolver rechecks the exact concept
submission, business version, decision/FileVersion tuple, active account and
company, and current Architectural Design read access. Fixed notice codes map
to the Design concept-history anchor; decision text and evidence are excluded.
The Design overview and transmittal review workspaces display the notice in
English and Arabic using the existing read controls. API and Web regression
sources remain unrun until the coordinated bulk pass.

### PL-16 Design comment assignment notices — 2026-11-12

Raising a Design comment now records a project notification for the exact
assigned Consultant Engineer in the same transaction as the comment history,
audit and `design.comment.raise` transition event. The resolver rechecks the
exact open comment and business revision, current assigned account, Design
appointment, discipline and `design.comment.respond` permission. The projection
contains a fixed code and same-project comment detail target only; it excludes
the comment text and drawing evidence. The Design inbox renders the notice in
English and Arabic. API/Web regression sources are deferred to the coordinated
bulk pass.

The same source-bound inbox now covers a Consultant correction resolved for
Owner review and an Owner dispute returned to the assigned Consultant Engineer.
Each notice carries the exact transition event ID and business revision.
Current comment state, assigned party, Design appointment, discipline and
corresponding close/dispute/respond permission are rechecked on list/open; newer
transitions suppress older action notices. Regression sources are deferred.

### PL-16 Site team change decisions — 2026-11-12

Consultant approval or rejection of a Contractor-proposed Site team member now
commits a typed `communications.in-app.requested` v1 intent with the review
transition and immediately persists the same recipient notice. Both use the
workflow transition event ID as their shared logical source key, so at-least-once
internal materialization cannot create a duplicate. The notice is addressed
only to the exact request submitter, carries a fixed code/title, category, safe
team-card path, and exact request team version, and omits review reason and CV
details. The materializer validates exact intent keys and code/category/role/
permission/target, then re-resolves the current Contract/account, awarded
company, submitter, request, current review, team/CV versions, and decision.
Misdirected or stale intents are suppressed. The inbox repeats current source
and Contractor Site Manager grant checks. The workflow does not expose email or
provider delivery; the notice does not authorize team commencement.

### PL-16 Payment IPC quantity decision — 2026-11-12

The QS decision and RE certification transactions record in-app project
notifications to the exact claim submitter using immutable source IDs/versions
and the same workflow transition event IDs. The RE return transaction notifies
only the QS account that recorded the exact source decision, after rechecking
its current execution appointment and `payments.ipc.qs-certify` scope. The
Contractor resolvers recheck the decision/claim/project/Contract binding, the
currently awarded Contractor company, active recipient account, and current
`contract.read` scope. The Owner dispute-response notice targets only the exact
Owner account that initiated the dispute and rechecks its current Owner payment
authority; the Owner instruction notice targets only the awarded Contractor
claim submitter after rechecking the exact Owner/QS/RE/claim/Contract sources.
Targets are the exact payment history card; notices contain no quantity,
amount, payment status, return comments, reduction reason, payable evidence,
or file metadata. Revoked or stale sources disappear from the inbox. Email and
payment effects remain disabled. See
[`spec 316`](../../specs/316-payment-quantity-decision-notifications/spec.md)
for deferred verification.

### PL-16 Tender deadline extension notices — 2026-11-12

Owner deadline extensions now persist an in-app project notice for each
registered bidder's explicit representative account when that active account
currently has `tender.status.read` as `contractor-estimator` on the exact
published Tender. The notice is tied to the same extension outbox event and the
immutable deadline record/version. Its resolver rechecks the Tender/project,
exact registration representative, active company/account, and current scoped
permission during materialization and every list/open/read. It uses a fixed
code and links to the Contractor Tender status page, where the current deadline
is shown; it contains no deadline value, reason, bid, price, or file data. The
existing live inbox, read controls, and EN/AR labels are reused. No email is
sent. See [`spec 317`](../../specs/317-tender-deadline-extension-notifications/spec.md);
all new regression sources remain deferred to bulk verification.

### T-03 / PL-16 Tender addendum issued notices — 2026-11-12

Addendum publication now records an in-app project notice for each currently
authorized registered Contractor representative captured by the addendum's
immutable audience snapshot. The notice shares the addendum's outbox event and
transaction, and its resolver rechecks the exact addendum/version, published
Tender/project, recipient company snapshot, current registration
representative, active account, and `tender.documents.read` grant. It links to
the Tender issued-documents workspace, where the existing exact-version
acknowledgement flow remains authoritative. The Contractor workspace reuses
the persistent inbox, live stream, and EN/AR copy. No email or tender-private
content is included. See
[`spec 318`](../../specs/318-tender-addendum-issued-notifications/spec.md);
all regression sources remain deferred to bulk verification.

### T-03 / PL-16 Tender clarification response notices — 2026-11-12

Consultant answers now create a fixed in-app notice in the same transaction as
the immutable response and transition event. Only the original question
requester is eligible, while that account remains the active registered
Contractor representative with `tender.clarification.submit` authority. The
resolver rechecks the exact response/version, clarification/Tender/project,
current representative, and scoped grant at every read. The target is the
exact clarification card in the Contractor documents workspace. The notice
contains no question or answer text and does not send email. See
[`spec 319`](../../specs/319-tender-clarification-response-notifications/spec.md);
regression sources remain deferred to bulk verification.

### F-04 / PL-16 Variation Order decision notices — 2026-11-15

An RE scope decision or Owner CEO value decision now creates an in-app project
notice for the original proposal author in the same transaction as its
immutable decision and transition event. The event resolver verifies the exact
decision, variation order, Contract/project, outbox event, causation command,
recipient identity, and current scoped Contract read access. The notice exposes
no decision rationale or value and links to the Variation Order history card.
It reuses the existing EN/AR inbox, live stream, and read controls; no email or
payment eligibility is implied. Regression sources are deferred to the bulk
Payments/notification verification pass.

### PL-16 Site meeting action completion Project Notifications — 2026-11-16

Action completion now writes one transactional Project Notification intent for
each account explicitly named by the immutable source chain: the action's
responsible owner and the minutes' assigning issuer. Duplicate accounts
collapse to one intent. The event intents pin the exact completion transition,
action version, meeting-minutes version, Project, Contract, and event timestamp.
Materialization and every inbox read verify the completion command/event chain,
the exact action/minutes link, current account identity, and current
`site.meeting.read` authority. The fixed code and safe meeting-minutes target
are the entire notice projection; action text, evidence, and private data are
excluded. The existing Site inbox behavior remains separate. Independent review
found the Site page's allowed-code filter omitted this notice, preventing it from
rendering there. The filter now includes the fixed meeting-action code; regression
sources cover its Site workspace filter and localized title/safe destination,
read/open denial after grant revocation, inactive-account suppression, and
mismatched minutes/action version linkage. Email and external providers remain
disabled. Regressions were not run, as directed; PL-16 remains open pending the
coordinated verification pass.
