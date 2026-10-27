# Task 041 — Verification

**Status:** locally verified; owner review pending. No commit, push, or deployment was made.

## Change
The Controlled Evidence migration now creates database triggers that reject updates and deletes to `controlled_file_versions` under both MySQL/MariaDB and SQLite. Inserts remain supported. Rollback removes both triggers before dropping the table. The Eloquent model's existing update/delete checks remain as an early application-level error.

The repository scope test now inserts distinct immutable rows for wrong-scope and replacement-lifecycle cases instead of rewriting an existing version to simulate invalid metadata.

## Evidence

- TDD red: the two new query-builder mutation tests failed before the migration change because direct update and delete succeeded.
- Focused: `vendor/bin/phpunit tests/Feature/ControlledEvidence/FileVersionMetadataRepositoryTest.php` — passed, 7 tests / 29 assertions.
- Full API suite: `php artisan test` — passed, 130 tests / 533 assertions.
- `vendor/bin/pint --test` — passed.
- `vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- Isolated SQLite migration smoke check on a temporary database: `migrate:fresh`; rollback 7 migrations (including Controlled Evidence and dependent local Design migrations); `migrate`; `migrate:status` — all exited 0 and the Controlled Evidence migration reported `Ran` after reapply. Temporary database files were removed.
- `git diff --check` and `git diff --no-index --check /dev/null <task-file>` — no whitespace diagnostics for task files.

## Limits
PHPUnit and the migration smoke check use SQLite. The MySQL/MariaDB trigger branch was added but not executed against MySQL in this environment. No upload or trusted ingestion path exists yet, so synthetic rows still enter tests directly. Provider-specific storage and Autodesk setup remain unimplemented and unresolved. This does not deliver private file viewing or complete Controlled Evidence.
