# Task 040 — Connect the shared action guard to a real Design command

**Status:** implementation in progress; owner review pending.

## Brief
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` plus the preserved uncommitted local implementation.
- **Owned files:** `apps/api/app/Modules/Design/Services/DesignDependencyService.php`; `apps/api/tests/Feature/Design/DesignDependencyTest.php`; this task's brief and verification record.
- **Required contracts:** approved Design dependency command in `specs/028-design-dependency-records/brief.md`; current scoped grant behavior in `specs/030-scoped-grant-runtime-enforcement/brief.md`; shared action guard in `apps/api/app/Modules/Foundation/Authorization/`.
- **Acceptance:** the real `POST /api/v1/projects/{projectId}/design/dependencies` path invokes the shared guard before mutation; the current Design role, appointment, project, and discipline authorization remains required; a shared-guard denial writes no dependency, audit, or outbox record; allow/retry behavior remains intact.
- **Checks:** focused Design dependency tests; full API suite; Pint; PHPStan; OpenAPI and Design contract validation; route check; `git diff --check`. MySQL integration remains required before asserting database-specific concurrency behavior.
- **Next dependency:** reviewed action guard integration, then the next Design lifecycle transition can build on live current-action enforcement.

## Boundaries
No new permission vocabulary, Design lifecycle status, external provider, deployment, merge, or notification behavior is introduced. This does not complete the Design workflow or the overall phase.
