# Wave 1 shared-platform reconciliation report

## Checkpoint

- **Branch / revision:** `feature/blueprint-completion` at `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- **Baseline preserved:** 218 tracked and 193 untracked pre-existing paths were present when this wave started. Nothing was staged, reset, stashed, deleted, committed, pushed, or changed in `tmp/`.
- **Tracker source:** live `Blueprint Authority — 75 tasks`, read-only on 2026-11-08. No Notion status or evidence record was changed.
- **Tasks inspected:** PL-01, PL-02, PL-03, PL-04, PL-05, PL-06, PL-07, PL-08, PL-09, PL-10, PL-14, and PL-16.

## Existing-work reconciliation

The dirty baseline maps to the requested task set as follows; all mappings are read-only reconciliation, not an ownership claim over the existing changes.

| Existing path group | Reconciled task IDs | Disposition |
| --- | --- | --- |
| `contracts/**`, `.github/workflows/ci.yml`, contract fixtures/OpenAPI/schema validators | PL-01, PL-09, PL-10 | Shared-contract, containment, and CI work; accepted PL-01 pins remain untouched. |
| `apps/api/app/Modules/IdentityAccess/**`, `apps/api/tests/Feature/IdentityAccess/**`, `apps/api/tests/Unit/IdentityAccess/**` | PL-02, PL-03, PL-14 | Scoped grants, current policy checks, and disposable projections. |
| `apps/api/app/Modules/ControlledEvidence/**`, `apps/api/app/Modules/Projects/**`, corresponding Project/unit tests | PL-04, PL-05, PL-06 | Exact-file, private delivery, and lineage/audit work. |
| `apps/api/app/Modules/Tender/**`, Tender API tests, Tender web BFF/routes/screens, `specs/149`, `specs/170`–`174` | PL-09 plus deferred Tender Wave 3 tasks | Pre-opening boundary remains intact; award/recommendation runtime is being removed, not extended. |
| `apps/api/app/Modules/Design/**`, `apps/api/app/Modules/Contracts/**`, `apps/api/app/Modules/Site/**`, their tests/migrations/seeders, and matching web routes | PL-03/PL-04 touchpoints plus Design, Contract, Site, Payment, and Web waves | Outside this Wave 1 implementation slice except where shared authorization/file boundaries are consumed. |
| `apps/web/**`, `docs/**`, `specs/**` not named above | PL-01/PL-10 touchpoints and later phase work | Preserved for the owning wave; no broad formatting or refactor performed. |
| `tmp/**` | None | Explicitly preserved and not inspected as implementation input. |

Local specs `114`, `115`, `117`, and `164` corroborate bounded PL-01, PL-02, PL-04, and PL-03 implementation slices. The live tracker still leaves every Wave 1 task open or review-gated, so this checkpoint does not claim task completion.

## Implemented shared-platform gap

**PL-14 / PL-08 security boundary:** the permitted-project Redis projection already reloaded current grants and rechecked Design appointments, but a cached non-Design project could bypass a current record-state restriction until the projection expired. A project that moved from an allowed to a disallowed state could remain visible through its cached list item.

The projection is now candidate-only. Before returning any cached item, the service reloads the exact project reference and reapplies the current scoped policy. A missing record, revoked/narrowed grant, expired/revoked Design appointment, selector mismatch, or changed record state bypasses the cache and regenerates the list from authoritative sources.

### This wave's exact file edits

- `apps/api/app/Modules/IdentityAccess/Services/ListPermittedProjects.php`
- `apps/api/app/Modules/IdentityAccess/Services/PermittedProjectListProjectionCache.php`
- `apps/api/tests/Feature/IdentityAccess/PermittedProjectListTest.php`
- `docs/superpowers/plans/2026-11-08-wave-1-shared-platform-report.md`

The first three files were already dirty before this wave; this checkpoint adds only the candidate-projection reauthorization behavior, its regression, and the cache contract clarification.

## Coverage and checks

- Added `test_project_list_rechecks_current_record_state_before_returning_a_cached_projection`. It uses an in-memory Redis-named test cache, primes an allowed project, changes only the authoritative project state, and requires the next identical request to return an empty list.
- Updated the existing cached-list regression to require live project-record reads as well as live grant reads.
- Syntax-only checks passed: `php -l` on the two service files and the feature test; path-scoped `git diff --check` passed.
- **Tests were intentionally not run**, including the new focused PHPUnit test, per the approved coding-batch sequence. The normal RED/GREEN execution evidence is therefore deferred to the fresh verification wave.

## Gated or remaining gaps

- **PL-01:** current accepted-evidence drift remains a review gate. No accepted pin, source index, coverage map, or decision mapping was refreshed. Any refresh requires the existing owner-authorized evidence scope and exact review.
- **PL-02/PL-03/PL-04/PL-05/PL-06:** wider grant-issuer authority, complete cross-company record/file/export matrices, same-version signature rules, auditor export, and external-storage/IAM proof remain open or decision-dependent.
- **PL-07:** Egypt defaults await a project-create contract; existing project settings remain unchanged.
- **PL-08:** broader role-queue/count/report acceptance depends on PL-02/04/06/14/16 and has no approved new reporting shape in this slice.
- **PL-09:** financial envelope content remains opaque and no opening, comparison, recommendation, award, LOA, or Tender-to-Contracts behavior was added.
- **PL-10:** full contract/API/web/CI verification is deliberately deferred.
- **PL-16:** generic recipient/channel routing, delivery attempts, and provider behavior remain gated; email stays paused.

## Risk and next dependency

The fail-closed cache check trades a bounded number of project-reference reads (at most the requested page size) for current authorization. A fresh verifier should run the focused permitted-project test against isolated MySQL, then the relevant IdentityAccess/Design authorization suites and the later coordinated bulk gate. The next dependency is that fresh verification, followed by the owner decision on the outstanding PL-01 evidence review and the unresolved PL-06/PL-16 contracts.
