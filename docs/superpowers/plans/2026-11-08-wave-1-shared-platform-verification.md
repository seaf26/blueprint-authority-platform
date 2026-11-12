# Wave 1 shared-platform verification

## Verdict

The reviewed cache path now treats cached rows as candidate IDs: it reloads each project, reapplies the current scoped grant and appointment policy, and returns current project fields. Disallowed record state, revoked or narrowed grants, missing projects, and expired Design appointments fall through to the authoritative list builder. One confirmed freshness defect was fixed: previously authorized cached rows still returned their stale label and record version.

## Scope and result

- Reviewed only `ListPermittedProjects.php`, `PermittedProjectListProjectionCache.php`, and `PermittedProjectListTest.php` for the implementation delta.
- Added a regression case requiring a cache hit to return the current project label and record version after they change.
- Focused command **skipped**: `cd "/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14/apps/api" && php artisan test tests/Feature/IdentityAccess/PermittedProjectListTest.php`.
- Isolation preflight applied the PHPUnit settings (`APP_ENV=testing`, MySQL at `127.0.0.1:3306`, database `blueprint_authority_platform_test`, empty `DB_URL`) and attempted a read-only database identity query. It was retried after the reported disk-space resolution; both attempts were refused, so the server/database identity could not be confirmed. Because this test uses `RefreshDatabase`, it was not run.
- Static checks passed: `php -l` on the changed service and feature test; `git diff --check` on the three reviewed paths.

## Remaining risk

Runtime acceptance is unverified until the dedicated test database is reachable and its isolation is confirmed. The focused test has not been run; no full suite or external effects were run.

## Checkout

- Branch: `feature/blueprint-completion`
- HEAD: `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`
- No commit, stage, push, reset, stash, or unrelated-path edits were made.
