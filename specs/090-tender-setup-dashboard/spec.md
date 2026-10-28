# Tender setup dashboard

## Goal

Give a protected Platform Tender setup operator a dashboard for managing the existing work-field catalog and exact Project + Work Field qualification criteria assignments.

## Authority and boundaries

- Read the existing Tender setup API contract; do not duplicate or widen its permission checks.
- Every read and write uses the current server-side session, the API Bearer token, and the API's exact `tender.setup.manage` authorization.
- Browser mutation routes require trusted origin and CSRF validation, strict allowlisted request fields, and an idempotency key.
- The dashboard does not grant permission, show sample data, or expose project/account directories. Project UUID is entered by the operator because no approved Project picker contract exists.
- Work-field labels/codes and criteria JSON are operator-supplied. Do not invent catalog entries or rubric semantics, scores, or pass thresholds.
- A criteria version is immutable; activation selects an existing version for the exact Project + Work Field pair.
- This permission does not grant Tender creation/publication, evaluation, award, or bid opening.

## Acceptance

1. An authorized operator can view active and inactive work-field catalog entries.
2. The operator can create, rename, and retire entries using the existing API semantics.
3. The operator can enter an exact Project UUID and Work Field, inspect that pair's criteria history, create an immutable supplied JSON version, and explicitly activate an existing version.
4. Unauthorized or unavailable API requests fail closed and the page explains that protected Platform setup permission is required.
5. No data is rendered from local fixtures, and no browser state is trusted as authorization.
6. Focused BFF, route, and dashboard checks plus strict typecheck, Biome, production build, and `git diff --check` pass.
7. Story/gate acceptance remains open for owner review.

## Approaches

- Build a custom permission system in the dashboard: rejected because Identity and Access already owns authorization.
- Add a project browser: rejected because no approved permitted-project contract exists for Platform operations.
- Use the existing scoped API behind a small server-backed dashboard with explicit Project UUID entry: selected because it preserves current authority and exact-pair boundaries.

## Decisions left to implementation

- Keep form state local and generate idempotency keys for each mutation.
- Validate JSON documents as non-empty objects, then pass them through unchanged; the server remains responsible for domain validation.
