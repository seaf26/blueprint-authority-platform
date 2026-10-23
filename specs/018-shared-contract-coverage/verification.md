# Verification — PL-01 shared contract coverage inventory

## Reviewed boundary

The source index was independently reconciled against the seven pinned handoff files: 105 stories, all 436 numbered criterion texts and hashes, 26 canonical decision texts and hashes, 75 task rows, 10 gates, and their explicit source-assigned links. The E-03 to BA-E17 task link and DEC-20 through DEC-26 task lists are retained exactly. DEC-01 through DEC-19 task associations remain labelled proposed. A task association is not evidence that a decision is settled.

The manifest records 50 partial criteria with criterion-specific accepted synthetic assertions, 380 missing, four unresolved, and two browser-presentation checks outside PL-01 contract scope. None is classified as fully verified. Each of the 434 partial, missing, or unresolved criteria has its own source-text gap, affected module, PL-01 contract action, and proposed downstream task. Eleven evidence records contain 54 assertions pinned to exact schema, fixture, test block, and relevant API or event identifiers at accepted revision `ae7ca8b0d50caa19304743dfd807226c6bd4c5e7`. Final evidence review narrowed eight assertion locators or claims, including grant revocation, notice disclosure, retention, NCR origin, and penalty reservation. The diagram distinguishes accepted shared vocabulary from proposed phase references and unresolved storage or lifecycle ownership.

Accepted specs 014–016 now have explicit evidence records and verification-file pins. Narrow partial links cover duplicate company identity, Owner organisation-registration permission, one-company dual Consultant appointments, grant-dependent project reads, record-specific duty denial, and synthetic audit/outbox correlation. The broader accepted recovery and hold proof in spec 014 retains three exact test locators labelled `awaiting-criterion-mapping` and points to affected open gaps; no missing criterion is silently upgraded on that basis. C04#2–#4 still have no criterion-specific accepted assertion for linked correction history, audit-event tamper denial, or scoped PDF export.

Final ownership review confirmed that Projects owns Project records, while Reporting owns rebuildable, non-authoritative metric/work-queue projections, consumer checkpoints, and ExportJob/Manifest targets. The map keeps Reporting's source-module and current-access references and its private Controlled Evidence export output reference explicit. Tender, Contracts, and Payments references now point to their actual foreign source modules rather than collapsing Design, award, contract, and Site facts into one target arrow. The corresponding C05, C07, C08, and C09 manifest module labels and C08/C09 dependencies were reconciled.

## Checks

The installed runtime is Node 22.23.2 at `/opt/homebrew/Cellar/node@22/22.23.2_1/bin/node`; no dependency upgrade was performed. Commands below run from `contracts/` unless noted.

| Command | Result |
| --- | --- |
| `node --test scripts/validate-pl-01-coverage.test.mjs` | Pass: 8/8 focused mutation groups, including source, authority, evidence, gap, completion, and diagram drift. |
| `node scripts/validate-pl-01-coverage.mjs` | Pass: reviewed source, coverage, evidence, gap, and diagram fingerprints. |
| `node --test scripts/validate-contracts.test.mjs` | Pass: 347/347 tests (the established 339 plus eight PL-01 tests). |
| `node scripts/validate-contracts.mjs` | Pass: aggregate contract fixture suites and PL-01 coverage validation. |
| `node scripts/lint-openapi.mjs` | Pass: 9 public documents. One existing warning remains for `GET /api/v1/health` lacking a 4XX response. |
| `git diff --check` | Pass. |

The validator rejects unsupported upgrades to verified coverage, fabricated or stale evidence identifiers and artifact pins, source/decision drift, generic or orphan gaps, optional-chat changes, and runtime or owner-acceptance claims. These checks establish traceable contract inventory only. They do not prove live API or UI behavior, provider delivery, database transactions, production authorization, or owner acceptance.

The contracts CI job uses `actions/checkout@v4` without a full-history setting. The validator therefore needs only committed files: it checks current schema, fixture, and API bytes against the frozen reviewed evidence catalog, and exact current test blocks plus the accepted test-file hash. For the aggregate test file, removing exactly the two PL-01 registration lines recovers the accepted hash. The source and evidence pins were independently compared with the handoff and accepted revision during this review; CI verifies their frozen digests and current artifacts but does not reconstruct unavailable historical Git objects. A run with `PATH=/nonexistent` and `GIT_DIR=/nonexistent` passed the standalone validator.
