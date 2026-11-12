# Task 041 — Enforce append-only FileVersion metadata in the database

**Status:** implementation is present and has SQLite evidence; owner review and MySQL/MariaDB trigger verification remain pending.

## Brief
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` plus preserved uncommitted local work.
- **Owned files:** `apps/api/database/migrations/2026_10_25_132000_create_controlled_file_versions_table.php`; `apps/api/tests/Feature/ControlledEvidence/FileVersionMetadataRepositoryTest.php`; this task's brief and verification record.
- **Authority:** accepted controlled-evidence exact-version contract (Notion PL-05 accepted at `085fb04`). The early Task 024 note about raw SQL mutation is superseded by this database-trigger implementation; its verification record is linked from `specs/024-controlled-evidence-runtime/verification.md`.
- **Acceptance:** SQLite and MySQL reject updates and deletes at the database boundary after FileVersion insertion; insert remains supported; migration rollback removes the append-only triggers before dropping the table; repository tests use distinct inserted fixtures rather than mutating immutable records.
- **Checks:** focused Controlled Evidence tests; full API suite; Pint; PHPStan; migration rollback/reapply smoke test under configured SQLite; `git diff --check`.
- **Next dependency:** a provider-neutral trusted FileVersion ingestion path; provider-specific storage setup remains unresolved and out of scope.

## Boundaries
No storage key, upload endpoint, Autodesk integration, deletion/retention policy, migration execution against production, merge, push, or deployment.
