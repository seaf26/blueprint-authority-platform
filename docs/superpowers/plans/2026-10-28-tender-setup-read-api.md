# Tender setup administration read API

## Goal

Give the existing protected Platform Tender setup operator a safe read view of the catalog and exact project/work-field criteria history, which is required before a management dashboard can be implemented.

## Steps

1. Inspect the current Tender setup repositories, mutation authorization, tables, and OpenAPI response envelopes.
2. Add isolated-MySQL tests first for current/retired field reads, exact criteria pair history/active version, and denial without the existing exact setup grant.
3. Add narrow read services and repository queries. Keep reads uncached and require authorization before returning data.
4. Register the two read operations in Tender routes and OpenAPI. Add focused contract checks for the returned shapes.
5. Run the focused MySQL regressions, scoped Pint/PHPStan, contract tests/OpenAPI lint, and diff checks.
6. Have a separate verifier inspect scope and data minimization, rerun focused checks on a fresh disposable schema, and fix confirmed findings.

## Constraints

- Preserve every pre-existing dirty or untracked file.
- Use the current `platform-tender-operations` / `tender.setup.manage` company-scoped authorization contract; never provision the grant here.
- No cache, no new role/permission vocabulary, no sample values, no criteria interpretation/threshold, no dashboard work, and no publishing/deployment/provider effects.
- Keep all Tender story/gate and final owner review open.
