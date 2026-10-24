# PL-02 implementation brief

- **Task:** PL-02, company accounts, consultant appointments, and scoped access.
- **Baseline:** `8c8733a77aaad7d436cf811fe1e44a00ce238bca` on `feature/pl-02-company-accounts-access`.
- **Owned files:** additive `apps/api/app/Modules/IdentityAccess`, Identity migrations and tests, plus this task record. No foreign Design, Contracts, or Projects tables are written.
- **Required contracts:** `identity.schema.json`, `project.schema.json`, `scope-grant.schema.json`, `scope-grant-v3.schema.json`, `access-delegation.yaml`, DEC-24, IA-01 v1, and PRJ-01 v1. Grant persistence supports each accepted company, project, tender, and contract scope shape.
- **Checks:** focused Laravel feature tests, API suite, Pint, PHPStan, and applicable contract validation.
- **Boundary:** JWT package/profile, issuance, login, refresh, logout, and profile API behavior remain unselected. The protected runtime seam receives an authenticated customer-account ID from a future selected authentication adapter; it does not implement sign-in.
- **Authority gap:** The accepted role-grantor matrix is not a runtime command-authorisation contract. Grant issue/revocation records the supplied actor and enforces target/account, scope, version, audit, and outbox invariants. `ScopedGrantMutationAuthorizer` is default-deny; a future selected current-actor/delegation adapter must authorize service calls before any HTTP command is exposed.
- **Next dependency:** Design and Contracts must publish appointment-read adapters before their formal appointment records can satisfy production policy checks. The default adapter denies appointment-gated access.
