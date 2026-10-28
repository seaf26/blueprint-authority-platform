# Tasks — scoped grant runtime enforcement

- [x] Require explicit grant context and restrictions in the issuance command.
- [x] Validate complete approved v2 and Design v3 shapes, including key sets, string lists, vocabularies, uniqueness, and wildcard exclusivity.
- [x] Persist grant context and restrictions in the existing transaction and fail closed for malformed stored rows.
- [x] Require one current grant to satisfy company, permission, scope, phase, discipline, Design discipline, and record-state checks.
- [x] Derive project record state from the owning project read reference; remove caller-supplied state from the authorization API.
- [x] Pass exact Design discipline context for drawing registration, lead assignment, and dependency actions; check a responsible account against both dependency disciplines.
- [x] Update authorization fixtures and add malformed-input, key-order, corruption, and context-separation tests.
- [x] Verify MySQL behavior and migration compatibility in a MySQL-backed environment.
- [ ] Owner review of the exact local result.

## MySQL verification checkpoint (2026-10-27)

- Confirmed the API testing connection uses MySQL and the dedicated `blueprint_authority_platform_test` database.
- `php artisan migrate:fresh --env=testing --force`: all 57 migrations applied successfully in timestamp order.
- After the fresh migration, `php artisan test tests/Feature/IdentityAccess/ScopedAccessTest.php tests/Feature/IdentityAccess/PermittedProjectListTest.php`: 19/19 passed, 80 assertions.
- This verifies scoped-grant runtime behavior and the test migration chain only. Owner review remains open; it does not close the broader Identity and Access stories.
