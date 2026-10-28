# Task 032 — Permitted Design drawing register read

## Goal

Let an authenticated project participant read the registered Design drawing metadata for one project, using the existing `design.workspace.read` scoped grant and current appointment rules. This supplies the first real Design workspace read path without implying that drawing revisions or files have been uploaded.

## Scope

- Add a thin API list endpoint and service/repository query owned by Design.
- Recheck current project and Design read authority on every request; mask inaccessible projects as not found.
- Return stable metadata for registered drawings only: ID, project, discipline, number, title, type, scale, status, record version, business revision, and registration time.
- Order deterministically by normalized drawing number then ID.
- Add a candidate OpenAPI operation and focused tests, including owner-company and appointed-consultant access plus denial cases.

## Boundaries

- No revision records, evidence access, file bytes, storage locators, CAD viewer, workflow decisions, or client-supplied state.
- This list contract is an implementation proposal because the accepted Design contract defines drawing detail references but no list operation. Do not claim BA-D acceptance from this slice; keep the operation marked candidate until owner review.
- No deployment, remote publishing, merge, or provider activation.

## Checks

- TDD API feature tests for response shape, current authorization, deterministic ordering, and safe denial.
- API test suite, Pint, PHPStan, Design OpenAPI validation, and `git diff --check`.

## Next

After this API read path is verified, connect the adopted dashboard shell to it through the existing server-only BFF boundary. Keep exact-version revision actions blocked until a valid evidence ingestion source is configured.
