# Task 033 — Dashboard Design drawing register

## Goal

Connect the adopted dashboard shell to the verified project Design drawing list through the existing server-only session/BFF boundary.

## Scope

- Reuse current server-side credential rotation and 401 retry behavior.
- Request only the selected project's Design drawing register, validate the API response, and expose an allowlisted result to the server-rendered page.
- Add a small project Design page with metadata, empty, inaccessible, unauthenticated, and unavailable states; reuse existing dashboard components and theme tokens.
- Link the current permitted-project list to the project Design page.
- Add focused parser/session tests, then run frontend tests, typecheck, build, and Biome for changed files.

## Boundaries

- The endpoint added in task 032 is a candidate API operation awaiting owner review.
- No browser-side bearer token, sample data, file URL, revision viewer, CAD viewer, or upload claim.
- No new theme or shared UI primitive.
- No deployment or remote publishing.
