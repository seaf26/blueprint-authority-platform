# PL-01 scoped notification contracts — verification record

## Source evidence

The fixture consumes validated `FX-SITE-001`. Site owns the IR clock, adjusted
deadline, escalation window, breach record and Consultant responsibility.
Communications binds exact Site record IDs, business versions, scope and times;
the human-v2 example equals Site's accepted event including its evidence pin.
An on-time IR emits no overdue notice. The overdue IR 10 creates one synthetic
Resident Engineer notice. Owner delivery for overdue and breach remains
`routing-unresolved`, with no named Owner recipient.

The Resident Engineer notice is persisted after its source event and evaluated
at 10:30 within Site's supplied 10:00–13:00 window. The later breach event is
an independent fixture scenario. Send/open/list/count/digest/attachment examples
derive results from current Site access at each operation time. A valid grant
for an accepted IR can retain historical notice access after completion while
the prompt is suppressed. Revocation or wrong scope conceals private results.
Ambiguous current assignments fail rather than choosing an inspector.

## Criterion status

| Criterion | Contract evidence | Status | Remaining proof |
| --- | --- | --- | --- |
| BA-C05 AC1 | Versioned supplied RE route with synthetic channels; Owner routes explicitly unresolved | Partial | Production recipient/channel matrix and templates |
| BA-C05 AC2 | Exact overdue Site source, due facts, display action, source-linked open projection | Partial | Live task link and actor-visible UI |
| BA-C05 AC3 | Current completion, reassignment, source window and permission suppress a stale prompt; valid current source/history access can retain the notice | Partial | Live queue behavior and final reassignment policy |
| BA-C05 AC4 | Scoped private notice IDs, source refs, counts and digests; denied projections are empty | Partial | Actual content and HTTP/API concealment |
| BA-C05 AC5 | Stable event/progress vocabulary | Uncovered | Transactional outbox, rollback silence and worker claim test |
| BA-C05 AC6 | Stable logical notice and numbered channel attempts; failed, uncertain, accepted and evidenced states remain distinct | Partial | Provider, retry/backoff, leases and recovery runtime |
| BA-C05 AC7 | Current access on modeled send/open and denied attachment projection | Partial | Live retrieval, attachments and race tests |
| BA-E08 AC1 | Site on-time/overdue binding and one RE notice | Partial | Required Owner route and production delivery |
| BA-E08 AC3 | Exact Site breach, IR, due facts and Consultant responsibility | Partial | Required Owner route and production delivery |

No Site command permission is granted by the `review-overdue-ir` display
prompt. The fixture's current `site.ir.assign` permission is only a supplied
eligibility signal for that synthetic RE prompt; Site assignment authority
remains unresolved. No former participant access is inferred.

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
