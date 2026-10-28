# Task 024 — local verification checkpoint

**Status:** implementation checkpoint for owner review; not Done. No commit, push, provider activation, or deployment was made.

## Implemented

- Added the Evidence-owned `controlled_file_versions` table and read-only Eloquent model.
- Kept the contract's opaque metadata ID separate from the exact UUID `fileVersionId` used by Design selectors.
- Added a repository that resolves one exact version and returns the full internal EvidenceRef pins: file/version IDs, object version, checksum, project and optional scope, and owning business version.
- Retained uploader attribution, lifecycle, replacement link, source Design pin, and correction metadata.
- Made instance-level Eloquent updates and deletes fail for an existing FileVersion row, preserving immutable metadata through the application model boundary.
- Added no storage URL/key, upload, file delivery, authorization, Autodesk, manifest, or conversion behavior.

## Checks

- TDD red: focused tests first failed because the table and repository did not exist.
- Focused FileVersion metadata tests: 5 tests / 25 assertions passed.
- Immutability regression checks: 2 tests / 4 assertions passed; both update and delete attempts throw and retain the source row.
- Full API suite: 127 tests / 523 assertions passed.
- Pint: passed.
- PHPStan: passed with 0 errors.
- `git diff --check`: passed.

Tests use Laravel's isolated SQLite database. A disposable MySQL service was not configured, so MySQL migration behavior was not exercised.

## Limits and next dependency

- There is no public API route or metadata ingestion service. Test records are seeded directly into SQLite. No source/provider is currently selected to supply authoritative object-version IDs and checksums.
- The repository lookup does not authorize a caller. An exact ID match is not access permission.
- Immutability is enforced for Eloquent model-instance update/delete calls. Query-builder/raw SQL writes are outside this guard, so no database-level immutable-row guarantee is claimed; a future trusted ingestion path must define and test append-only persistence.
- Design drawing registration now consumes the existing Identity appointment boundary, but no revision-membership command or upload path is exposed. Revision ingestion still needs a source/provider contract and a separate implementation slice.
