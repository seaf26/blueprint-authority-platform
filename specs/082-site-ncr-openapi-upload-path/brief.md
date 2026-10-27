# Site NCR evidence OpenAPI path alignment

## Task

Align the Site OpenAPI paths for manual NCR evidence upload and exact-version download with the existing Laravel API routes.

## Authority and boundaries

- Laravel routes: `apps/api/routes/api.php` (`POST .../{recordId}` for upload and `GET .../{fileVersionId}` for download).
- Contract owner: `contracts/openapi/phases/site.yaml`.
- No API route, Site workflow, role, schema, or runtime behavior changes.

## Acceptance checks

- OpenAPI describes a single unambiguous path shape for both methods (OpenAPI requires identical path-template names); the POST operation documents `evidenceId` as the target business-record ID and the GET operation documents it as the exact FileVersion ID.
- Add a regression that fails on the current documented mismatch.
- Run Site contract tests/validator, aggregate OpenAPI lint, and `git diff --check`.

## State

Local contract correction. Existing story/gate acceptance remains open.
