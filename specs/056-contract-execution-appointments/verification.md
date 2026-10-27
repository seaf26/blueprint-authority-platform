# Verification — Contracts execution appointment source

## Focused evidence

- `vendor/bin/phpunit tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`:
  passed, 4 tests and 15 assertions on MySQL.
- The focused tests cover exact contract scope, foreign-contract denial,
  inclusive appointment start, exclusive appointment end, and denial when the
  contract is Draft. The HTTP test confirms the endpoint returns only contract
  ID, business version, state, programme status, and site activation, and that a
  grant scoped to another contract receives the same 404 as a missing record.

## Integration limits

- After Tender registration integration, `composer test` passed on MySQL with
  **197 tests and 1,185 assertions**. `composer run format:check`,
  `composer run analyse` (0 errors), and `git diff --check` passed.
- The Contracts and Tender migrations were applied to the isolated local app
  schema, and PHPUnit defaults to MySQL with a distinct test database name.
- Contract creation from an accepted Letter of Award, signature recording,
  appointment administration, site activation, and downstream Site access are
  not implemented here.
- This is not owner-reviewed or story-complete.
