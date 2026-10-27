# Design comment inbox and dashboard

**Task:** Give assigned Design reviewers and engineers a scoped comment list and a live dashboard path into the existing review actions.
**Current revision:** `eacc924` plus preserved local work (uncommitted).
**Authority:** Approved DES-01 v1 and BA-D07–BA-D09; `specs/048-design-review-comment-loop/verification.md`.
**Dependencies:** Current API user/session contracts; Design comment detail and command endpoints; exact private FileVersion revision references.
**Owned files:** Design comment query/repository/service/controller/routes, OpenAPI and contract fixture validator, Next.js server data/BFF, Design comment inbox/detail pages and forms, focused tests, and task evidence.

## Acceptance checks

- `GET /api/v1/projects/{projectId}/design/comments` returns only comments visible through current Design workspace discipline grants or directly assigned to the current Owner Reviewer/Consultant Engineer with the corresponding current action and appointment.
- Comment detail is readable by its assigned Engineer when the Engineer has current response authority, even without a broad workspace-read grant. Project ID and current role/assignment are rechecked on every request.
- The dashboard shows a server-loaded, project-scoped comment list with state, Major/Minor classification, drawing number, exact revision, and assigned workflow side; it links to a detail view with current responses and audit history.
- The assigned Engineer can submit a response and optional exact correcting revision. The assigned Owner Reviewer can close or dispute a resolved comment. The dashboard only offers actions returned by server-visible current access; the API remains authoritative.
- Mutations use same-origin and CSRF checks, closed request schemas, server-side session storage, and API reauthorization. No access token is exposed to browser JavaScript.
- Loading, empty, inaccessible, unavailable, and unauthenticated outcomes are explicit. No sample data or private storage locator is shown as live.

## Boundaries

- Do not build a markup/meeting-reference editor until its exact evidence semantics are accepted.
- Do not add notification delivery, private CAD viewing, export, or review SLA behavior.
- A page link to a revision may show revision metadata only; it must not imply that file bytes are viewable.
- Keep theme tokens and shared UI components; no redesign.

## Required verification

API focused/full tests, PHPStan, Pint, contract fixture/schema validation, OpenAPI lint, web unit tests, lint/type/build, and `git diff --check`. Report MySQL concurrency integration separately.
