# Task 042 — Verification

**Status:** locally implemented and verified; owner review pending. No commit, push, merge, or deployment was made.

## Change

Added an authenticated multipart upload command for an existing Design revision reservation. The current grant, active Design appointment, discipline assignment, project, drawing, and reservation are rechecked before immutable metadata is committed. The bytes are written through the provider-neutral private local disk adapter and SHA-256 is checked against the stored bytes.

Uploader, company, project, reservation ID, business version, and server time come from server state. Uploads create a controlled FileVersion; binding that FileVersion to the Design revision remains the separate `attach-evidence` command. The response excludes the storage object ID, checksum, storage path, URL, and bytes. Identical command retries return the original version; changed input under the same command ID conflicts.

The API contract is registered in both the Design phase document and the aggregate OpenAPI document.

## Evidence

- Focused upload tests: `vendor/bin/phpunit tests/Feature/Design/DesignDrawingRegistrationTest.php --filter 'upload_rechecks_current_grant|private_exact_file_version|without_active_discipline_assignment'` — 3 tests, 37 assertions passed.
- The focused tests cover allowed upload, private placement, server-derived metadata, safe response fields, identical retry, changed-content conflict, missing discipline assignment, and a grant revoked after file staging. The revocation case confirms no FileVersion/receipt is committed and staged bytes are discarded.
- Full API suite: `vendor/bin/phpunit` — 133 tests, 570 assertions passed.
- Formatting: `vendor/bin/pint --test` — passed.
- Static analysis: `vendor/bin/phpstan analyse --memory-limit=1G` — passed, 0 errors.
- Contract validation: `npm run validate` — passed.
- OpenAPI lint: `npm run lint:openapi` — passed for all 9 public contract documents. It reports the existing health endpoint warning (no 4xx response) and Node.js 20 deprecation notices.
- Route check: `php artisan route:list --path=upload-evidence` — one authenticated upload route registered.
- Isolated SQLite migration smoke check — fresh migration, rollback of the upload-receipt migration, and reapply all succeeded; the temporary database was removed.
- Whitespace checks: `git diff --check` and checks on new task files — passed.

## Limits and next work

- Verification used SQLite. MySQL trigger/migration behavior was not run against a MySQL server.
- The storage adapter is local-only. S3, Autodesk, private viewing/download, signed URLs, file format/size rules, retention, and provider activation are outside this slice; related product/provider choices remain unresolved.
- No dashboard upload UI was added.
- Uploading creates an exact FileVersion but does not attach it to or advance the Design revision. The existing attach command remains a separate user action.
- This completes only the local upload slice. It does not complete Controlled Evidence, the Design phase, or the broader workflow API gap.
