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

## Fresh independent verification and correction, 2026-10-23

The verifier started from clean candidate `f17ff42d7889f1ad9336cd50056054a286dfae3a`
on `bug/pl-01-grant-discipline-vocabulary`. The accepted base
`24ccd982c5430661376682f91d58be22d9f8b2f6` was an ancestor. The initial
five focused tests and both standalone validators passed, but the following
gaps were confirmed by source and code review:

1. The shared Design read predicate required a Consultant appointment for every
   role, so an Owner user with a valid same-company project grant could not read.
2. `validate-api-contracts.mjs` checked legacy HTTP cases only. The new Design
   selector had no source-derived list/detail response examples or safe-error
   cases in that validator.
3. The one-project page test returned no second item even before access changed,
   so it did not prove revocation on a subsequent page.
4. Conversion rejected a valid v2 Design grant containing both Architectural
   and Structural and could throw on a malformed grant; Electrical had no
   explicit conversion case.
5. The v3 snapshot had no source-generation check, leaving a stale projection
   indistinguishable from a current one in the reference checker.

Correction commit `6b32f85db27ef8cbe815a1896ef8b6b6c9c738ea` adds an Owner
role/fact case and second appointed Consultant project; checks source generation;
validates v2 before whole-grant conversion; adds supported-both and Electrical
cases; and validates twelve additive Design HTTP requests and responses against
the dereferenced OpenAPI operations. List/detail use the same complete-grant
helper as direct reads. The next-page case advances source generation and
revokes the second project's grant while reusing the original cursor. Mutation
tests reject a leaked list project, an unsafe detail 200, and a removed detail
selector. No accepted legacy fixture or v2 schema was edited.

### Reproduced commands and results

All commands below ran from the repository root with installed Node 22.23.2.
The focused tests are included in the cumulative count.

| Command | Independent result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-grant-discipline.test.mjs` | 7/7 passed, 0 failed; cumulative tests 72–78. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | 229/229 passed, 0 failed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-grant-discipline.mjs` | Passed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-api-contracts.mjs` | Passed, including additive Design HTTP cases. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | Passed, including grant-discipline and API suites. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | Six of six documents valid. The unchanged root health route produced one `operation-4xx-response` warning; Redocly also printed an update notice. |
| `git diff --check` | Passed before correction commit and after evidence edits. |
| `git merge-base --is-ancestor 24ccd982c5430661376682f91d58be22d9f8b2f6 HEAD` | Exit 0 before edits. |

Byte comparison ran this command; all six files were identical to the accepted
base:

```bash
python3 - <<'PY'
import hashlib, subprocess
paths = ['contracts/schemas/scope-grant.schema.json', 'contracts/fixtures/identity-project-access.fixture.json', 'contracts/fixtures/identity-project-api.fixture.json', 'contracts/schemas/site-contracts.schema.json', 'contracts/openapi/phases/site.yaml', 'contracts/fixtures/site.fixture.json']
base = '24ccd982c5430661376682f91d58be22d9f8b2f6'
for path in paths:
    current = open(path, 'rb').read()
    old = subprocess.check_output(['git', 'show', f'{base}:{path}'])
    print(f'{path}: {"IDENTICAL" if old == current else "CHANGED"} {hashlib.sha256(current).hexdigest()}')
PY
```

| Path | SHA-256 |
| --- | --- |
| `contracts/schemas/scope-grant.schema.json` | `219af404c81cdb7ac66f3bf4c772bd15dfb1267d956d4600fe913cd7891c48b2` |
| `contracts/fixtures/identity-project-access.fixture.json` | `cddf5076257c182faf95a4abc0751f0f1af92309382dee071c86065a87f919ce` |
| `contracts/fixtures/identity-project-api.fixture.json` | `b4e37d644bf4f3fd81ef9dec46b068dd01f675850f4646d8ff1e1f1fcb27d74b` |
| `contracts/schemas/site-contracts.schema.json` | `c6a0ec7aba43882f6fa3796cddbab2c87d4f797a6c0478d52034f9e786100258` |
| `contracts/openapi/phases/site.yaml` | `b29c69923b3c9ad0a78a7c16b48e1a7f0c2d711836a86f66e4056872006ad201` |
| `contracts/fixtures/site.fixture.json` | `132f52387a59dfb7489dbc26b49261886b2a90e03547f2c41a1ef1c273a3a756` |

Source coverage remains partial. BA-D01 AC1–2 support the exact five top-level
names and seven configured MEP child names, not leads, statuses, or UI
navigation. BA-C01 AC4 and BA-C02 AC2–3/AC5 have synthetic allowed/denied
read evidence, not live interface or API enforcement. BA-C02 AC4 has a
next-page revocation example but no administrative write or audit-history
implementation. Technical Design appointment/role-family and HTTP field shapes
are proposed artifact encodings for Seaf's review. Effective-time equality,
scope/child inheritance, appointment and departure lifecycle, JWT settings,
legacy migration, SQL/runtime revocation, concurrency, and production access
remain unverified or unresolved. No browser or worker dev server was started.
PL-01 remains In progress; this correction is ready for Seaf's review only.
