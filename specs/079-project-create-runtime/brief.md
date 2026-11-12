# Project create runtime — task brief

- **Task ID:** 079 — Project create runtime.
- **Status:** Implementation authorized by the owner's standing full-development instruction; remains open pending bulk verification and review.
- **Starting revision:** Current `feature/blueprint-completion` source; preserve all existing worktree changes.
- **Owned files:** Projects API/service/migration, API and web regression sources, authenticated BFF and project creation UI, OpenAPI/schema/fixture, and route inventory. Projects must not write Identity Access tables or create grants.
- **Contract sources:** `contracts/schemas/project.schema.json`; `contracts/fixtures/identity-project-access.fixture.json`; `contracts/fixtures/access-delegation.fixture.json`; `specs/002-identity-project-contracts/spec.md`; `specs/003-identity-project-api-contracts/spec.md`; `specs/013-access-delegation-contracts/spec.md`.
- **Accepted authority available:** current own-company `owner-ceo` or `owner-project-manager` with an active `project.create` company-scope grant; body-supplied actor/company/role/grant authority is prohibited and an applicable separation-of-duties denial wins. The existing runtime predicate is `CurrentCustomerAuthority::canCreateProjectForOwnCompany`.

## Command contract selected for implementation

The prior brief treated the missing command contract as an approval blocker. The owner has now authorized implementation prerequisites and routine contract choices for this development cycle. Implement the smallest safe command with these boundaries:

- Request accepts a trimmed project label of 1–160 characters and optional `ui_locale`, `timezone`, and `currency`. Locale is `en`, `ar`, or null; timezone is an IANA identifier or null; currency is an uppercase ISO 4217 code or null. Omitted and null values remain unset. Actor and owner company always come from the current authenticated account.
- Require current company-scoped `project.create` authority for Owner CEO or Owner Project Manager; recheck it inside the write transaction.
- Create with opaque, non-operational status `draft`; record version, business revision, and settings version are 1. Persist only the optional presentation settings explicitly supplied; blanks remain `NULL`, and settings source references are empty. Do not infer country, schedule, disciplines, appointments, concept gate, Tender, Contract, or commercial values.
- Require an `Idempotency-Key` of 3–128 characters, scoped to the current customer account. Exact retries replay the original project reference and settings; changed label or settings with the same key conflicts.
- Project row, immutable `project.created` audit (including the initial presentation settings), idempotency receipt, and transactional `project.created` outbox event commit atomically.
- Return the created project reference. Projects does not issue or alter `project.read` grants; later reads still use the Identity Access workflow.
- Synthetic request, response, and event example: [`contracts/fixtures/project-create.fixture.json`](../../contracts/fixtures/project-create.fixture.json).
- Source checklist and verification boundary: [`tasks.md`](tasks.md) and [`verification.md`](verification.md).

## Deferred acceptance checks

- Failing-first MySQL feature proof on `blueprint_authority_platform_test`, using normal test lifecycle only.
- Allowed current Owner CEO/Project Manager create; deny cross-company, stale/revoked/wrong-role/wrong-permission grants, duty conflict, malformed body, and body-supplied identity/scope.
- Prove the project, required audit, and required outbox write commit atomically, while no prohibited cross-module side effect occurs.
- Verify exact HTTP/BFF response shapes, same-key idempotent replay, changed-input conflict, and tenant-authority denials.
- Focused MySQL tests, API suite, Pint, PHPStan, relevant contract checks, and `git diff --check`.

## Remaining integration dependency

Project creation intentionally does not grant access. The creator must use the existing scoped-access workflow to obtain `project.read`; do not create an implicit grant in the Projects command. The API, BFF, and bilingual creation form are now connected. The separate access-grant user journey and all verification remain open.
