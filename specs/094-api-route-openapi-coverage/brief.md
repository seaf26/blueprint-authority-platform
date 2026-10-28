# API route/OpenAPI coverage

- **Task ID:** 094 — API route/OpenAPI coverage.
- **Status:** Local implementation and independent verification complete; owner acceptance pending.
- **Starting revision:** `8ecdcf3a8e1a69ae5852e4324e26d1f21bdb8f46` on `feature/site-rfi-answer-inspection-link`; the working tree was clean before this task.
- **Owned files:** `contracts/fixtures/api-route-inventory.fixture.json`, `contracts/fixtures/api-route-openapi-unresolved.fixture.json`, `contracts/scripts/validate-api-route-openapi-coverage.mjs`, its focused Node test, the API inventory-drift feature test, aggregate validator/test registration only as needed, `contracts/openapi/v1.yaml` registrations that point to existing approved phase operations only, and this task's checkpoint records.
- **Required contracts:** `apps/api/routes/api.php` and `php artisan route:list --json`; `contracts/openapi/v1.yaml`; approved phase documents under `contracts/openapi/phases/`; repository and API `AGENTS.md` instructions.
- **Boundary:** The validator inventories externally exposed Laravel `api/v1` methods. It excludes framework OAuth, internal BFF, local storage, and non-API routes. It must neither invent operation semantics nor change Laravel runtime, module business logic, accepted evidence pins, providers, payments, deployment, or remote state.
- **Checks:** red/green focused Node coverage, aggregate validator, Node 22+ Redocly lint, and `git diff --check`. Use the bundled Node `v24.19.0` at `/Users/seafgamel/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node`; CI remains pinned to Node 22.
- **Next dependency:** unresolved runtime operations without an authoritative approved OpenAPI operation remain explicitly reported for owner/contract follow-up.
