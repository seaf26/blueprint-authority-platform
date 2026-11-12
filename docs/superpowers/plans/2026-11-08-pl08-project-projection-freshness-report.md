# PL-08 project projection freshness checkpoint report

## Acceptance map

| Acceptance | Runtime boundary | Checkpoint result |
| --- | --- | --- |
| A stale cache or revoked grant cannot leak a project | Every request resolves the current customer account and active MySQL grants, and rechecks every cached project through `PermittedProjectAccess` | Existing fail-closed behavior retained. |
| Cache scope includes the actor, account, company, selectors, page, cursor, and current grant facts | `ListPermittedProjects::projectionKey` includes those values and the current grant facts | Existing behavior retained. |
| Membership changes refresh the visible project list | The key now includes current authorization facts for every granted candidate project | Fixed for appointment-based membership changes. |
| Guessed or cross-tenant projects fail closed on cache hit | Cached entries are loaded again from MySQL and must match the current project-scoped grant, company, record state, and appointment policy | Existing fail-closed behavior retained. |
| Redis remains a read projection | MySQL is queried for account, grants, membership facts, and cached project reauthorization; cache failure follows the established MySQL path | Existing authority boundary retained. |

## Exact gap and change

The cache key included current grant facts but not the current effective appointment result. A Design user with a valid unchanged project grant and no effective appointment cached an empty page. If an appointment then became effective, the second request reused that empty cached projection because there were no cached rows to reauthorize; it remained under inclusive until the 30-second TTL expired.

`ListPermittedProjects` now derives a small, current MySQL authorization fact for each candidate project before looking up the projection. The fact is the current `PermittedProjectAccess` result for the same account, grants, and selectors, so an appointment becoming effective changes the cache key and causes a fresh authoritative list read. Revocation and guessed/cross-tenant protections remain evaluated through the existing current-grant and current-record checks.

## Regression source

`test_project_list_refreshes_cached_design_projection_when_an_appointment_becomes_effective` first caches an empty Design list for a user with a scoped project-read grant but no appointment. It then creates an effective Design appointment without changing the grant and requires the next read to return the project. The grant remains active at version 1, proving the refresh came from live membership rather than grant invalidation.

## Paths changed

- `apps/api/app/Modules/IdentityAccess/Services/ListPermittedProjects.php`
- `apps/api/tests/Feature/IdentityAccess/PermittedProjectListTest.php`
- `docs/superpowers/plans/2026-11-08-pl08-project-projection-freshness-report.md`

No OpenAPI, Redis configuration, permission vocabulary, identity/JWT design, or UI contract changed.

## Tests and checks

- Added one Identity Access feature-test source for an appointment becoming effective after an empty projection is cached.
- Tests, database, Redis, build, browser, and contract validation were not run, per the batch instruction.
- Only changed-PHP syntax and scoped diff/whitespace hygiene are to be run for this checkpoint.

## Remaining limits

- This checkpoint covers the permitted-project projection only. PL-08 queue counts, source-linked reports, and broader PL-14 projection consumers remain outside this work.
- The fact lookup intentionally reuses the existing MySQL authority policy and does not turn Redis into an authorization source.
- PL-08 remains unverified and is not claimed complete. Bulk verification and Owner review remain required.
