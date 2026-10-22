# PL-01 current-user and permitted-project API contracts

## Scope

Define the customer-read API agreement only: current user, permitted project list, and permitted project detail. The contract uses the accepted `project.read` facts and contains no live endpoint, authentication package, policy, database, or dashboard work.

## Acceptance criteria

- `GET /api/v1/me`, `GET /api/v1/projects`, and `GET /api/v1/projects/{projectId}` require bearer authentication with no public alternative.
- Public data is closed and minimal: current user identity or project reference only. Project list and detail use identical project vocabulary.
- Every list item and detail response derives from a single complete current `project.read` grant tuple. Company, tender, and contract scope alone do not discover a project.
- Phase and discipline only narrow context; omission needs the matching `ALL_*` grant restriction. Record state is authoritative server context, not request input; absent server state fails a restricted grant.
- Safe `401`, `403`, `404`, `400`, and `503` errors have stable code, safe message, and retryability. Missing and inaccessible projects share `404`.
- Pagination is ID-ordered, bounded at 100 (default 25), filters/deduplicates before pagination, has no total, and rechecks access on every page.

## Source mapping

| Source | Contract evidence |
| --- | --- |
| BA-C01 | Customer identity, one-company reference, customer/platform separation |
| BA-C02 | Project identity references and parent-bound project access |
| BA-C03 | Complete grant tuple and context narrowing |
| BA-C08 | Safe current-user and project disclosure/error boundaries |
| BA-C09 | Versioned project references, correlation/timestamp/source metadata |
| DEC-24 | Project authority derives from current, explicit accepted grants |

## Boundaries

Lifecycle-to-record-state mapping, appointment/departure detail, JWT implementation, revocation races, SQL policies, browser transport, and frontend rendering remain unresolved or separate implementation work.
