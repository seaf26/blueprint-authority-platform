# PL-01 access delegation contracts — verification record

## Revision and scope

- Accepted base: `0fffd8df1226c6ebfd5c112375f198eec38eb146`
- Branch: `feature/pl-01-access-delegation-contracts`
- Validated implementation commit: `05b247fac5309a8307f48f7708429815e6208ec6`
- Scope: additive schemas, source fixture/evaluator/tests, standalone and
  aggregate OpenAPI registration, and documentation only. No runtime, UI,
  dependency, legacy schema/fixture, Communications consumer or delivery change.

## Commands and results

| Command | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-access-delegation.test.mjs` | 4/4 passed; included in cumulative tests. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-access-delegation.mjs` | Passed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | Passed, including access delegation. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | 233/233 passed, 0 failed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | Seven documents valid. The inherited health route emits one `operation-4xx-response` warning; Redocly printed an update notice. |
| `git diff --check` | Passed. |
| accepted-artifact `git diff --quiet` comparison | All checked Identity/v2/v3 grant, workflow/event, Communications and phase schemas/fixtures byte-identical to the accepted base. |

## Corrections during implementation

1. The first focused red run correctly failed because the new evaluator module
   did not exist.
2. Strict schema compilation exposed missing explicit string types on
   date-time values and relative cross-schema references. The schema now uses
   explicit strings and canonical schema IDs.
3. Aggregate OpenAPI verification initially found 52 operations where its
   phase-only document list expected 49. The access-delegation document is now
   included in that aggregate comparison, preserving its 49 phase operations
   plus the three registered access operations.
4. Explicit revoked, superseded and expired invitation-acceptance cases were
   added after the first green run.

Fresh independent verification remains required before Seaf review; PL-01
remains In progress. This contract proof does not establish live JWT/SQL
authorization, transaction atomicity, concurrent acceptance or invitation
delivery.
