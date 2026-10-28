# Task 023 — local verification checkpoint

**Status:** implementation checkpoint for Seaf review; not Done. Design now supplies an authoritative read lookup for its own appointment records. Identity composes that lookup with its current database grant check.

## Evidence

- TDD red observed: the new tests first failed because the Design appointment model/table/adapter did not exist; the grant boundary regression also showed an exact-end grant incorrectly allowed.
- `cd apps/api && php artisan test tests/Feature/Design/DesignAppointmentAccessTest.php` — passed, 4 tests / 10 assertions.
- `cd apps/api && php artisan test` — passed, 71 tests / 196 assertions.
- `cd apps/api && ./vendor/bin/pint --test` — passed after applying Pint’s import-order fixes.
- `cd apps/api && ./vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- `git diff --check` — passed.

## Enforced rules

- Consultant company, exact project and authorised role must match a Design-owned appointment with `active` status.
- Effective time includes the start and excludes the end for both appointments and Identity grants.
- A Design appointment does not replace a current Identity grant. A grant does not replace an appointment.
- Identity continues to deny Execution appointment checks until the Contracts runtime supplies its own lookup.

## Deliberate limits

- No appointment create/change API, Identity grant mutation, departure reassignment or Execution appointment runtime is included.
- There is still no Design drawing workflow endpoint. Exact-version Evidence runtime is the next dependency before a guarded Design command is safe to expose.
- MySQL integration was not run; tests used Laravel’s isolated SQLite test database. No configured disposable MySQL service was present.
