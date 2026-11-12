# PL-08 project projection freshness independent verification

## Review findings

- `ListPermittedProjects` resolves the current mapped account and queries active grants from MySQL before computing its cache key. Candidate project IDs are derived only from those current project-scoped `project.read` grants.
- Before the cache read, the service resolves each candidate project from the project reader and evaluates it through `PermittedProjectAccess::allowsWithCurrentGrants`. That existing policy checks the current account company, project grant scope and permission, record state, selectors, and effective Design appointment where required.
- The ordered authorization facts (`project_id`, `authorized`) are included in the JSON facts passed to SHA-256. An appointment changing a candidate from unauthorized to authorized changes the key while grant facts remain unchanged, so the former cached empty page cannot be selected.
- On a cache hit containing rows, the service reloads each project and reauthorizes it from current grants before returning current fields. Revoked grants, changed company scope, changed record state, guessed IDs, and cross-tenant projects therefore continue to fail closed under the existing MySQL checks.
- The key contains actor/account/company IDs, grant facts, selectors, page size, cursor, and authorization booleans/project IDs; it does not contain credentials or secrets. The actual Redis key remains a fixed prefix plus a 64-character SHA-256 digest. Facts use sorted candidate IDs and sorted grants for stable serialization; the projection remains subject to its existing 30-second TTL.
- The new regression first reads and caches an empty page for a valid unchanged Design grant with no appointment. It adds an effective appointment, repeats the same request, and requires the project to appear while the grant stays active at version 1. This exercises the change in authorization facts rather than grant mutation.

No scoped defect was found in the change, regression source, or report. No implementation correction was needed.

## Paths reviewed

- `apps/api/app/Modules/IdentityAccess/Services/ListPermittedProjects.php`
- `apps/api/tests/Feature/IdentityAccess/PermittedProjectListTest.php`
- `docs/superpowers/plans/2026-11-08-pl08-project-projection-freshness-report.md`

## Checks

- PHP syntax checks passed for `ListPermittedProjects.php` and `PermittedProjectListTest.php`.
- Scoped `git diff --check` and trailing-whitespace scan passed for the reviewed paths and this verification note.
- Tests, DB/Redis, build, browser, contract validation, Notion, and Git actions were not performed.

PL-08 remains unverified and is not claimed complete. Bulk verification and Owner review remain required.
