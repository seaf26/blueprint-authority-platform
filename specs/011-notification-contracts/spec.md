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
| BA-E08 AC1 | Site on-time/overdue binding and assigned Consultant Site Engineer notice; required Owner delivery unresolved | Partial |
| BA-E08 AC3 | Site breach and Consultant responsibility bound; required Owner delivery unresolved | Partial |

## Remaining decisions and runtime limits

Owner role/channel selection, production routing matrix and templates, reminder
timing, provider semantics, retry/backoff/leases, retention, replay authority and
live attachment access remain open. This contract does not prove MySQL atomicity,
rollback silence, concurrent claims, real provider delivery or formal action
execution. The separate Design discipline vocabulary gap does not change the
accepted grant schema in this slice; these Site examples use Structural scope.
