# Permitted project list runtime

## Goal

Implement the accepted `GET /api/v1/projects` read contract so the dashboard can load only project references the current customer account may read. Preserve the work already in the local checkout; this slice stays local for review.

## Source authority

- `contracts/openapi/v1.yaml` (`listPermittedProjects`)
- `specs/003-identity-project-api-contracts/spec.md`
- `contracts/schemas/scope-grant.schema.json`
- `contracts/schemas/project.schema.json`

## Acceptance checks

- Require Passport bearer authentication and a mapped active customer account.
- Derive candidate projects only from current, direct project grants containing `project.read`; never use company, tender, or contract scope to discover projects.
- Make project list and detail use the same complete grant, restriction, Owner relationship, and Design appointment predicate.
- Require each returned project to pass one complete grant tuple; never combine separate grants to assemble permissions or restrictions.
- Persist and evaluate grant restrictions using the approved `phases`, `disciplines`, and `recordStates` vocabulary. Missing restriction data fails closed for this list.
- Use authoritative project status as server context. Caller parameters narrow a grant; they do not grant authority. Unsupported or malformed selectors receive stable `400` responses.
- Deduplicate and order candidate project IDs before bounded pagination (default 25, maximum 100). Recheck current access on each page and return no total.
- Bind opaque continuation cursors to the authenticated user, selectors, and page size. Reject malformed, foreign, or mismatched cursors with a safe `400`.
- Return only `id`, `label`, and `record_version`, with page and request metadata matching OpenAPI.
- Add focused tests for authentication, no grants, direct scope, mixed grants, restrictions, project state, pagination, cursor binding, and access revocation between pages.

## Safety boundaries

- No project lifecycle state mapping is inferred. Project `status` is only compared as an opaque server-provided record-state value.
- No platform/company-wide or parent-scope grants imply project visibility.
- No UI, project creation, phase workflow, lifecycle transitions, or deployment work.
- Existing grant records without the newly stored restrictions do not acquire broader access; they are omitted from this list until explicitly represented.

## Review evidence

Record focused and full API checks in `verification.md`. Do not claim a source story complete from this endpoint alone.
