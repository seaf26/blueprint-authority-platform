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

- This file records the original metadata-only slice. Later implementation adds scoped upload/replacement commands and private byte delivery through `PrivateEvidenceObjectStore`, with a local adapter; this does not make the storage adapter a production provider or supply production credentials.
- The repository lookup does not authorize a caller. An exact ID match is not access permission.
- Database-level update/delete protection was added later and is documented with focused evidence in [Task 041](../041-controlled-evidence-append-only/verification.md). Its MySQL/MariaDB branch still needs execution in the coordinated MySQL verification pass.
- Upload services and domain workflows now persist exact immutable FileVersion metadata, but no universal unscoped file-management endpoint exists. Each feature remains responsible for its own authorization, record/version binding, and evidence kind.
- Provider-hosted storage, external signing links, retention/deletion policy, and Autodesk integration remain outside the verified implementation. Do not infer any of these from the local adapter or synthetic fixtures.
