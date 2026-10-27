# Verification — Tender Contractor registration

## Focused evidence

- `php artisan test --filter=TenderRegistrationTest`:
  passed, 4 tests and 24 assertions on MySQL.
- Covered current Contractor registration, same-key replay, changed-input
  idempotency conflict, duplicate registration denial, wrong company type, and
  wrong tender scope. A role-denial case proves Contractor Estimator cannot
  register despite holding the action grant; only Contractor Contracts Manager
  can register. Successful registration writes one record, one audit and one
  outbox event.

## Full integration evidence

- `php artisan test`: **202 tests and 1,219 assertions passed** on MySQL.
- Pint passed; PHPStan passed with `--memory-limit=512M` (0 errors); and
  `git diff --check` passed.
- The registration migration was applied to the isolated local app schema.
- The aggregate contracts validator still reports three stale Tender API
  evidence references (EV-TENDER / BA-T09); updating accepted evidence pins is a
  separate integration review gate and remains open.
- No real notification, bid, financial data, award, or signature operation is
  performed by this slice.
- This is not Owner-reviewed or story-complete.
