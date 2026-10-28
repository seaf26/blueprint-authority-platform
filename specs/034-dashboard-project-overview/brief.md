# Task 034 — Dashboard project overview

## Goal

Give a signed-in user a simple project landing page using the existing `GET /api/v1/projects/{projectId}` read contract.

## Scope

- Reuse the established server-side BFF session and token refresh flow.
- Validate and allowlist the API's current project summary fields only: ID, label, and record version.
- Add a project page using the adopted dashboard shell and link to the current Design register page.
- Replace the direct Design link in the project list with an open-project link.
- Add parser/session tests and run frontend tests, typecheck, build, and changed-file Biome.

## Boundaries

- No project creation, project status inference, guessed data fields, or claims about unavailable phase workflows.
- No browser-side bearer token, sample data, or theme/UI-system changes.
- The project page and underlying list endpoint remain pending authenticated user review.
- No deployment or remote publishing.
