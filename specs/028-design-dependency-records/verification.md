# Task 028 — Design coordination dependency records

**State:** local implementation verified; awaiting Seaf's review. This is not an accepted task, and BA-D01 remains Unverified.

## What changed

- Added project-scoped `GET` and `POST /api/v1/projects/{projectId}/design/dependencies` routes.
- Recording requires a current project-scoped `design.dependency.record` grant, an active Design appointment, and the `consultant-project-director` role. The permission identifier remains a candidate pending owner review.
- A responsible customer account must already have current `design.workspace.read` authority for the same project. The project Owner company uses its authoritative owner relationship and does not need a Consultant appointment; other companies need a matching active Design appointment.
- Records store distinct canonical upstream and blocked disciplines, a nonempty reason, responsible account, open status, actor, version, and server time. A repeated identical command returns its original result; changed reuse of its command ID returns conflict.
- The dependency, command receipt, Design audit, and typed outbox event are written in one transaction. No Identity grants are created.
- Updated the internal project reference so Design can compare the current company to the authoritative Owner company. Existing Design catalog and register reads now enforce the same Owner-versus-Consultant appointment rule.
- Added request, response, and event contract coverage and connected all Design runtime paths in the aggregate OpenAPI document.

## Evidence

- TDD red: dependency requests initially returned 404 because the routes and runtime were absent; the Owner company read case also returned 404 before the access rule was added.
- `cd apps/api && php artisan test tests/Feature/Design/DesignDependencyTest.php` — 8 tests / 38 assertions passed.
- `cd apps/api && php artisan test` — 102 tests / 354 assertions passed.
- `cd apps/api && ./vendor/bin/pint --test` — passed.
- `cd apps/api && ./vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- `cd contracts && node scripts/validate-design.mjs` — passed.
- `cd contracts && npm test` — 359 tests passed.
- `cd contracts && npm run lint:openapi` — passed for 9 public contract documents. Existing health-operation 4xx warning remains; the local Node 20 runtime also prints its support deprecation notice.
- `cd contracts && node scripts/validate-phase-integration.mjs` — passed after adding the six Design runtime paths to the aggregate OpenAPI document.
- `cd apps/api && php artisan route:list --path=design/dependencies` — shows the protected GET and POST routes.
- `git diff --check` — passed.
- Tests use SQLite. `docker ps` could not connect to the local Docker daemon, so MySQL-specific behavior is unverified.

## Limits and remaining decisions

- `design.dependency.record` is a candidate permission, not an accepted permission contract.
- No close route was added: the approved sources do not identify who may close a dependency. Resolution text, closer identity, close time, and the effect of open dependencies on freeze remain unresolved.
- No graph-cycle rule or automatic dependency closure was inferred.
- No connected Design dashboard screen was added in this slice.
- BA-D01 criteria about the configured project register and MEP catalogue have partial runtime support, but the story still lacks the close path and owner review. Do not mark BA-D01 or the Design phase complete.
- No commit, push, merge, deployment, or external provider action was performed.

## Next

Review the local dependency API and candidate recording permission. Before connecting a project-specific screen, implement and verify the live current-user/permitted-project server API path; the runtime currently has a project detail lookup but no permitted-project list endpoint, and the web instructions prohibit treating template or fixture data as live. Then connect the scoped register and open dependency records to the dashboard. Keep close authority and freeze behavior blocked until their approved rules are available.
