# Project create runtime — task brief

- **Task ID:** 079 — Project create runtime.
- **Status:** Blocked before production code; not Done.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`.
- **Owned files if unblocked:** `apps/api/app/Modules/Projects/**` for a create controller/service/repository and focused `apps/api/tests/Feature/Projects/**`; a Projects-owned migration only if the accepted command needs one. No Identity Access, Design, Contracts, Tender, Site, web, or cross-module table writes.
- **Contract sources:** `contracts/schemas/project.schema.json`; `contracts/fixtures/identity-project-access.fixture.json`; `contracts/fixtures/access-delegation.fixture.json`; `specs/002-identity-project-contracts/spec.md`; `specs/003-identity-project-api-contracts/spec.md`; `specs/013-access-delegation-contracts/spec.md`.
- **Accepted authority available:** current own-company `owner-ceo` or `owner-project-manager` with an active `project.create` company-scope grant; body-supplied actor/company/role/grant authority is prohibited and an applicable separation-of-duties denial wins. The existing runtime predicate is `CurrentCustomerAuthority::canCreateProjectForOwnCompany`.

## Critical gate — blocked

The accepted contracts do **not** pin a project-create command. In particular:

- `project.schema.json` is a Project **reference** shape, not a command schema: it requires `label`, `status`, versions, and settings, but supplies no create request, response, or field-validation rules beyond structural minimums.
- The Project status is deliberately opaque in the existing Project-owned migration, and the accepted Identity/Projects fixture explicitly leaves lifecycle policy unresolved. No initial status value or lifecycle meaning is selected.
- The accepted access-delegation contract proves issuance of `project.create` authority, not execution of a project-create command or its audit/outbox event shape.
- The accepted permitted-project API contract explicitly limits itself to reads and records project creation as outside scope.

**Proposed owner choice:** accept a Projects-owned create-command contract that fixes: (1) the caller-supplied fields and their precise validation/normalization, including whether `label` is the only mutable input; (2) the server-selected initial `status`, `recordVersion`, `businessRevision`, `settingsVersion`, timezone/currency/source-ref defaults or required inputs; (3) the success/error envelope and idempotency/concurrency semantics; and (4) the required audit and outbox event types/payloads. Once accepted, a local-only implementation can use the existing server-side authority predicate and one transaction without creating grants, company records, appointments, disciplines, concept gates, or commercial data.

## Acceptance checks if unblocked

- Failing-first MySQL feature proof on `blueprint_authority_platform_test`, using normal test lifecycle only.
- Allowed current Owner CEO/Project Manager create; deny cross-company, stale/revoked/wrong-role/wrong-permission grants, duty conflict, malformed body, and body-supplied identity/scope.
- Prove the project, required audit, and required outbox write commit atomically, while no prohibited cross-module side effect occurs.
- Focused MySQL tests, API suite, Pint, PHPStan, relevant contract checks, and `git diff --check`.

## Next dependency

Owner acceptance of the exact Projects create-command/lifecycle and audit/outbox contract described above; then repeat the critical gate before writing the first failing runtime test.
