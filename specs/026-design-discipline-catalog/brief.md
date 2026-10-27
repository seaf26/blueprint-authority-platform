# Task 026 — Project-scoped Design discipline catalog

**Status:** active local implementation; owner review pending.

## Goal and authority

Implement the read-only canonical discipline catalog needed by BA-D01 while the project-specific lead/dependency configuration contract is still incomplete. Sources: the approved BA-D01 story, DES-01 v1, and `contracts/schemas/design-discipline.schema.json`. Current base: `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; preserve all existing local changes.

## Owned files

- `apps/api/app/Modules/Design/**` catalog service and controller
- `apps/api/routes/api.php`
- Focused Design API feature tests
- `contracts/openapi/phases/design.yaml`
- This task's brief and verification

## Required behavior

- `GET /api/v1/projects/{projectId}/design/disciplines` returns the canonical five-discipline and seven-MEP-child vocabulary from the approved schema.
- Require a current project-scoped `design.workspace.read` grant and the current role-matched Design appointment. Return the same not-found response for absent/inaccessible projects.
- The response explicitly identifies itself as a catalog and does not claim a project lead, project status, configured dependencies, or a configured project register.
- Keep the service read-only; do not create placeholder rows or grants.
- Document that D-01 project configuration remains a separate follow-up because the exact permission identifiers and lead-assignment write authority are not in the approved permission catalogue.

## Checks

Test-first feature coverage for allowed, missing-grant, missing-appointment, wrong-project, and exact catalog vocabulary; full API suite, Pint, PHPStan, Design contract validation and OpenAPI lint, and `git diff --check`. Tests use synthetic data and SQLite unless a disposable MySQL integration service is available.

## Next dependency

Continue BA-D01 project configuration after specifying its exact Identity permission identifiers and lead-assignment authority. Do not infer lead assignment from a grant, appointment, or drawing-registration assignment.
