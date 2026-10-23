# PL-01 Design grant vocabulary — implementation verification record

## Revision and scope

- Accepted base: `24ccd982c5430661376682f91d58be22d9f8b2f6`
- Branch: `bug/pl-01-grant-discipline-vocabulary`
- Validated implementation commit: `2fc0d778a286594875174e88b8638073ddefca6a`
- Scope: additive `scope-grant/v3`, closed approved Design vocabulary, source
  fixture, direct-read and permitted-project predicate consumption, and the
  additive `design_discipline` selector. No API/Laravel runtime, UI, Site
  workflow, legacy fixture, or v2 schema was changed.

## Supported criteria and limits

| Criterion | Contract evidence | Status |
| --- | --- | --- |
| BA-D01 AC1 | Exactly architectural, structural, mep, low-current, civil; each has a current complete grant read | Partial |
| BA-D01 AC2 | Plumbing is an MEP child metadata entry and schema rejects it as a top-level grant selector | Partial |
| BA-C01 AC4 | Wrong company and wrong project cases deny access | Partial |
| BA-C02 AC2–4 | Same-grant role/permission/time/project facts plus effective Design appointment are required; absent, revoked, expired and missing-appointment cases deny while explicit Consultant cross-company access passes | Partial |
| BA-C02 AC5 | Structural cannot borrow the Architectural grant's dimensions; matching evaluates one complete grant | Partial |

The explicit conversion preserves every non-restriction field for one
Design-only Architectural or Structural v2 grant and rejects Mechanical,
Electrical, Plumbing, wildcard, and mixed forms without partial output. It
does not migrate legacy data or broaden any v2 grant. `design_discipline`
requires `phase=Design`, rejects a simultaneous legacy `discipline`, rejects
wildcards, and participates in new cursor context while old cursor encoding is
unchanged for old queries. Each returned page re-evaluates current grants.

This synthetic contract proof does not establish live JWT/SQL authorization,
runtime revocation behavior, migrations, concurrency, appointment/departure
lifecycle, child-level grants/inheritance, or production access enforcement.
Fresh independent verification remains required before Seaf review.

## Commands and results

| Command | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-grant-discipline.test.mjs` | 5/5 passed. Included as cumulative tests 72–76. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-grant-discipline.mjs` | passed. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | 227/227 passed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | passed; includes v3 grant-discipline suite. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-api-contracts.mjs` | passed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | all six documents valid; inherited root health-route 4XX warning only. |
| legacy SHA-256 comparison with `24ccd982…` for v2 schema, identity-project-access fixture, and identity-project-api fixture | all byte-identical. |
| `git diff --check` | passed. |

## Corrections during implementation

1. The first focused red run correctly failed because
   `validate-grant-discipline.mjs` did not exist.
2. The initial missing-appointment source fixture accidentally used the
   appointed consultant company. The fixture was corrected to use a separate,
   unappointed company; the derived denial then passed.
3. A selector regression test showed `ALL_DISCIPLINES` was not rejected by the
   helper itself. The helper was hardened to reject non-approved values as well
   as the OpenAPI parameter schema rejecting them.
