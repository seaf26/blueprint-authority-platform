# Contract handover creation dashboard

## Goal

Connect the existing active-contract handover creation command to the dashboard so the appointed Resident Engineer can record the inspection date, handover date, conditions, constraints, and observations, choose the exact currently eligible Owner Project Manager and Contractor Site Manager, and attach exact-version evidence before sign-off readiness can proceed.

## Authority and boundary

- Source: approved SIT-01/CT-01 module designs and BA-M11 AC01; existing Contracts API and handover OpenAPI command.
- Work only in the current local workcopy on `feature/dashboard-login-action-gates`. Preserve all dirty/untracked work.
- MySQL and the existing Contracts command remain authoritative; no change to legal signatures, accepted LOA, contract activation, payment, or Site inspection behavior.
- The API already rechecks active contract, current Resident Engineer grant, exact contract versions, distinct signer accounts, and current exact-contract party grants. The dashboard must not substitute for these checks.
- Any signer-discovery interface belongs to IdentityAccess, which owns grant/account reads. Contracts calls a scoped published interface; no module writes another module's tables.
- Return only eligible account ID and display label for this exact contract to a currently authorized Resident Engineer. Fail closed when no eligible signer exists. Never accept caller company/role or weaken the existing command checks.
- Keep exact version pins, session-backed BFF, same-origin/CSRF checks, stable idempotency, append-only evidence references, and private file behavior.
- A handover may be created as a draft and receive evidence afterward. Sign-off readiness and any Site-activation write require at least one linked FileVersion whose attachment row and controlled file version both match the exact current handover revision, project, and Contract scope.

## Owned files

- `apps/api/app/Modules/IdentityAccess/**` for a minimal scoped signer-directory query/interface implementation.
- `apps/api/app/Modules/Contracts/**`, `apps/api/routes/api.php`, migration only if strictly necessary, and Contracts feature tests for the read projection.
- `contracts/openapi/phases/contracts-phase.yaml`, `contracts/openapi/v1.yaml` and matching contract tests.
- `apps/web/src/server/auth/**`, `apps/web/src/app/api/contracts/**`, the existing site-handover page/panel, focused web tests, and `apps/web/package.json` only if required.
- This spec's task and verification records.

## Required verification

- Test-first MySQL coverage for active eligible candidates, wrong-company/wrong-contract/revoked/expired/inactive grants, unauthorized caller, privacy-safe output, and create-command atomicity/idempotency.
- Web coverage for the creation form, exact request pins, CSRF/origin/session boundary, duplicate submit retry, API errors, and refresh after success.
- Run focused and full API tests, PHPStan/Pint, web foundation tests/typecheck/build/Biome, OpenAPI lint, and `git diff --check`.

## Explicit non-goals and open dependencies

- No contract signing/activation until the accepted Egyptian signature method is validated.
- No new account/role/delegation workflow, legal signature claim, external notification, push, merge, or deployment.
- BA-M11 remains unverified until all acceptance criteria, downstream Site workflow, and owner review are complete.
