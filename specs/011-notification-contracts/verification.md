# PL-01 scoped notification contracts — implementation record

## Scope and source bindings

The fixture consumes `FX-SITE-001` through the existing Site validator:

- on-time IR `30000000-0000-0000-0000-000000000001` creates no overdue event;
- overdue IR `30000000-0000-0000-0000-000000000010` preserves original due
  `2026-10-23T08:00:00+03:00`, adjusted due `2026-10-23T09:00:00+03:00`, and
  Consultant responsibility;
- breach IR `30000000-0000-0000-0000-000000000009` preserves breach
  `35000000-0000-0000-0000-000000000001` and the same supplied due facts.

Focused tests mutate producer, source, scope, timing, event versions, breach refs,
logical notice identity, channel identity, recipient grant/assignment/source state,
and a valid alternate grant/reassignment. They also retain an uncertain provider
acceptance and demonstrate Reporting progress changing independently of
Communications progress.

## Criterion status

| Criterion | Named assertion | Status | Limit |
| --- | --- | --- |
| BA-C05 AC1 | `system event bindings reject producer, source, version, scope and evaluated time mutations`; logical `eventId + purpose + recipientId` identity | Modeled | No transactional outbox/claim implementation |
| BA-C05 AC2 | `human v2 and system v1 are explicit compatibility forms`; Reporting/Communications checkpoints are distinct | Modeled | Consumer recovery store is not implemented |
| BA-C05 AC3 | `logical notice identity deduplicates separately from channels and preserves honest external outcomes` | Modeled | No real email/realtime provider or formal-action executor |
| BA-C05 AC4 | `current scoped source access governs send/open/list/count/digest/attachment` | Modeled | Synthetic contract checks, not JWT/SQL/realtime enforcement |
| BA-C05 AC5 | same named scoped-access assertion; revoked grant and completed/reassigned source mutations deny/suppress | Partial | No live queue, cache invalidation or race test |
| BA-C05 AC6 | named count/digest/attachment denial cases expose no result on unauthorised source access | Modeled | No HTTP response/API concealment proof |
| BA-C05 AC7 | `current scoped source access...`; read only records notice state and has no business transition fixture | Partial | No live business-action/task queue runtime |
| BA-E08 AC1 | `on-time source creates no notice while overdue and breach retain exact Site facts` | Modeled | Source is the Site synthetic fixture, not a production clock |
| BA-E08 AC3 | same assertion preserves actual IR, breach ref, original/adjusted due times and Consultant responsibility | Modeled | No canonical Owner role/channel is selected |

The human-v2 compatibility example remains a normal accepted human event; it does
not fabricate a system actor. The Owner routing record remains deliberately
supplied/synthetic and creates no production recipient default. No duty denial is
applied to ordinary read operations because the approved source does not define one.

## Commands executed

| Command | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-communications.test.mjs` | 8/8 passed |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-communications.mjs` | passed |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | 204/204 passed |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | passed; aggregate includes Communications |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | six documents valid; inherited root health 4XX warning only |
| `git diff --check` | passed |

No hosted CI, runtime atomicity/concurrency/delivery, provider behavior, legal
signature effect or full PL-01 completion is claimed.
