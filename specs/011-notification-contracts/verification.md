# PL-01 scoped notification contracts — verification record

## Source evidence

The fixture consumes validated `FX-SITE-001`. Site owns the IR clock, adjusted
deadline, escalation window, breach record and Consultant responsibility.
Communications binds exact Site record IDs, business versions, scope and times;
the human-v2 example equals Site's accepted event including its evidence pin.
An on-time IR emits no overdue notice. The overdue IR 10 creates one synthetic
assigned Consultant Site Engineer notice. Owner delivery for overdue and breach remains
`routing-unresolved`, with no named Owner recipient.

The assigned Consultant Site Engineer notice is persisted after its source event and evaluated
at 10:30 within Site's supplied 10:00–13:00 window. The later breach event is
an independent fixture scenario. Send/open/list/count/digest/attachment examples
derive results from current Site access at each operation time. A valid grant
for an accepted IR can retain historical notice access after completion while
the prompt is suppressed. Revocation or wrong scope conceals private results.
Ambiguous current assignments fail rather than choosing an inspector.

## Criterion status

| Criterion | Contract evidence | Status | Remaining proof |
| --- | --- | --- | --- |
| BA-C05 AC1 | Versioned supplied route to the exact assigned Consultant Site Engineer with synthetic channels; Owner routes remain unresolved | Partial | Production recipient/channel matrix and templates |
| BA-C05 AC2 | Exact overdue Site source, due facts, display action, source-linked open projection | Partial | Live task link and actor-visible UI |
| BA-C05 AC3 | Current completion, reassignment, source window and permission suppress a stale prompt; valid current source/history access can retain the notice | Partial | Live queue behavior and final reassignment policy |
| BA-C05 AC4 | Scoped private notice IDs, source refs, counts and digests; denied projections are empty | Partial | Actual content and HTTP/API concealment |
| BA-C05 AC5 | MySQL outbox rows carry stable source event IDs; a worker claims only committed rows, rollback inserts remain invisible, and internal event handoff is retryable | Partial | Simultaneous claim proof, durable consumer idempotency and producer-specific delivery mapping |
| BA-C05 AC6 | Outbox handoff has stable IDs, bounded leases, redacted failure state and retry backoff | Partial | Logical notice/channel attempt model, provider retry and delivery evidence |
| BA-C05 AC7 | Current access on modeled send/open and denied attachment projection | Partial | Live retrieval, attachments and race tests |
| BA-E08 AC1 | Site on-time/overdue binding and one RE notice | Partial | Required Owner route and production delivery |
| BA-E08 AC3 | Exact Site breach, IR, due facts and Consultant responsibility | Partial | Required Owner route and production delivery |

No Site grade permission is granted by the `review-overdue-ir` display prompt.
Site dispatch authority is settled: Contractor submission creates an open task;
an eligible Consultant `execution-site-engineer` claims it through `site.ir.claim`.
The overdue fixture routes to that exact claimant and rechecks the current scoped
claim grant and assignment. Runtime queue visibility and transactional first-claim
locking remain unimplemented. No former participant access is inferred.

## Candidate update (2026-10-27)

- `node --test contracts/scripts/validate-site.test.mjs contracts/scripts/validate-communications.test.mjs` — 57/57 passed on Node 20.20.0; Node 22 is unavailable in this checkout.
- `node contracts/scripts/validate-communications.mjs` — passed.
- The aggregate `node contracts/scripts/validate-contracts.mjs` rejects the changed Site/Communications evidence because the existing PL-01 artifact pins still point to the accepted prior revision. Those pins were left unchanged, so this update remains a local candidate.

## Executed gates

| Command | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-communications.test.mjs` | 26/26 passed |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-communications.mjs` | passed |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | 222/222 passed |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | passed; includes Communications |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | six documents valid; inherited root health 4XX warning |
| `git diff --check` | passed |

This is a synthetic contract proof. It does not prove atomicity, concurrency,
delivery, JWT enforcement, legal signature effect or full PL-01 completion.

## Runtime outbox relay evidence

The local Foundation module now exposes `outbox:relay`. It uses MySQL
`FOR UPDATE SKIP LOCKED`, unique row claim tokens and expiring leases. Event
handoff carries the immutable source event ID; unregistered consumers are not
acknowledged. Failures are retried with capped infrastructure backoff and a
redacted error. A rolled-back producer insert is invisible to the relay.
The command is scheduled once per minute as `outbox:relay --limit=100`, with
overlap prevention and Laravel single-server locking on the configured shared
database cache. It has not been run against development outbox rows in this
checkpoint. The schedule invokes internal consumers only; it does not enable an
email, provider or separate worker process.

`WorkflowEventInbox::consume` also provides a transactional per-consumer receipt
keyed by `(consumer_id, event_id)` for idempotent database-only handlers. A failed
callback rolls back its receipt; a repeated event is skipped for that consumer.
It is infrastructure for database-only notification materializers, not a
provider integration.

## Grade D NCR creation notices — 2026-11-09 (source only; unrun)

- `RecordGradeDNcr` writes a distinct typed in-app intent for each currently
  authorized source-bound RE, Contractor Site Manager and Owner Project Manager.
  All three identities come only from the current completed signed handover; the
  separate Grade-D Site Engineer remains decision attribution, not the RE route.
  Missing or revoked authority
  suppresses the individual recipient without fabricating an alternate.
- The intent rows share the Grade D transition event ID as the logical source key
  and are deduplicated by that key plus recipient when materialized. They bind
  the exact decision, linked NCR, rejected inspection, Project/Contract/version,
  discipline, role and required appointment. They contain no reason, evidence,
  response, payment or provider data.
- Materialization and inbox reads recheck the complete source chain, active
  handover designation, recipient company/role and current `site.ncr.read`
  scope before materializing or showing a row. They also require no latest NCR
  decision or a consistent non-closed `further-instructions` decision; a closed
  or inconsistent latest decision suppresses delayed materialization and hides
  an already persisted row. A revoked Owner intent records a suppressed
  database-only attempt.
- Added unrun source regressions for the exact three-recipient set, scope and
  redaction, revocation suppression, logical dedupe, delayed-relay-after-close,
  post-close inbox concealment, and relay schedule locks.
  The command center also maps the static Grade D system title to EN/AR display
  copy without changing the persisted title, category or target; authored titles
  remain source text under their natural direction.
  No test, linter, validator, relay, migration, seeder or provider worker was
  run for this checkpoint.

- Focused `WorkflowOutboxRelayTest`: 5 tests / 30 assertions passed on MySQL.
- Full API suite: 224 tests / 1,385 assertions passed; Pint format check passed;
  PHPStan passed with 0 errors; repository `git diff --check` passed.
- A controlled two-connection MySQL contention test confirms a competing relay skips a locked row and publishes it once after release. No real notification delivery is claimed.
- `contracts/scripts/validate-phase-integration.mjs` passes. The full aggregate contract regression is 360/362 with two failures caused by the unchanged accepted Tender coverage references EV-TENDER/BA-T09 criteria 1, 3, and 4; the aggregate validator reports those same three stale operation references. This is an existing integration review blocker, not evidence that notification delivery is complete.
