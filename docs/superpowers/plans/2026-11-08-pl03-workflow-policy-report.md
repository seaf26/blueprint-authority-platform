# PL-03 workflow policy enforcement checkpoint

- **Task:** PL-03 — Enforce action-level policies and separation of duties; implementation checkpoint only.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` (`feature/blueprint-completion`). Changes remain local and uncommitted.
- **Live acceptance source:** PL-03 task page fetched 2026-11-08 from the `Blueprint Authority — 75 tasks` tracker. Done requires API and web denial for unauthorized submit/review/approve/sign/export, with exact-record duty denial overriding combined grants. Tracker state remains Review; no status was changed.
- **Local checkpoint contract:** `specs/164-pl03-current-policy-workflow-enforcement/spec.md`; it targets the Design dependency write, requiring one current grant plus matching active Design appointment and re-resolution of the complete policy and responsible-account workspace access before receipt lookup or writes.

## Integration paths

- `DesignDependencyController` → `DesignDependencyService::record` → `CurrentCustomerAuthority` / `ScopedAccessPolicy` and `DesignWorkspaceAccess` → `CurrentActionExecutionGuard` → transaction and `DesignDependencyRepository`.
- `CurrentCustomerAuthority` resolves the active user-to-customer-account mapping and asks the database-backed scoped policy for one qualifying project grant, role, permission, Design appointment, phase, disciplines, and project state. Redis is not used as authorization authority.
- The generic action guard rechecks request permission and project/company scope. The Design service must supply the workflow-specific role, appointment, phase, discipline, and responsible-read facts itself.

## Actual gap

The working diff already contained the transaction-time Design policy recheck for the precheck-to-write race. Inspection found its `QueryException` recovery still read a command receipt and returned the stored result without that full Design policy recheck. A revoked actor could therefore receive a replay result through the exception fallback even though the normal transaction path denied them before receipt lookup.

## Changes

- **Changed paths:** `apps/api/app/Modules/Design/Services/DesignDependencyService.php`, `apps/api/tests/Feature/Design/DesignDependencyTest.php`, and this report.
- Retained the existing transaction-time current-policy check before idempotency receipt lookup and persistence.
- Added a shared `currentPolicyAllows` check for the same active actor/company mapping, `consultant-project-director` role, `design.dependency.record` permission, matching active Design appointment, Design phase, both command disciplines, and responsible account's current workspace-read access.
- Applied that check to the `QueryException` receipt-recovery path before it reads a receipt.
- Added a regression that records a command, revokes the director grant while forcing the query-exception recovery path, and expects denial with dependency, receipt, audit, and outbox counts unchanged.
- Preserved the existing dirty regression for revocation between precheck and transaction when only a wrong-role grant remains.

## Tests and checks

- Added/retained focused sources in `apps/api/tests/Feature/Design/DesignDependencyTest.php`.
- Tests were **not run**, as directed. No PHPUnit, MySQL, formatter, static analysis, contract validation, build, browser, or migration checks were run.
- `php -l apps/api/app/Modules/Design/Services/DesignDependencyService.php` — passed.
- `php -l apps/api/tests/Feature/Design/DesignDependencyTest.php` — passed.
- `git diff --check -- apps/api/app/Modules/Design/Services/DesignDependencyService.php apps/api/tests/Feature/Design/DesignDependencyTest.php` — passed.
- `tmp/` and all unrelated dirty changes were preserved.
- The final broad read-only source/test lookup was truncated by the tool output limit; it was non-blocking because the Design policy and appointment integration paths were available in the returned output. No further repository scans were made.

## Remaining gates

- Run the focused Design dependency MySQL lifecycle tests and adjacent authorization/replay tests during the deferred bulk pass.
- Validate PHP formatting/static analysis and cross-module authorization/contract coverage during that pass.
- PL-03 still requires broader real workflow-service and web/API action coverage, including submit/review/approve/sign/export and configured duty-separation paths, plus PL-01/G0 and PL-02 dependencies, PL-04 export delivery contract evidence, and owner review.
- This checkpoint does not mark PL-03 complete.
