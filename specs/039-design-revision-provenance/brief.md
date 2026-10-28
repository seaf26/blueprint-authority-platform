# Task 039 — Preserve exact revision uploader and time

- **Work type:** API and dashboard working feature, proposed response shape awaiting owner review.
- **Task:** Preserve the immutable Evidence FileVersion's uploader actor and server-recorded time alongside the Design revision, and show those facts in the scoped revision history.
- **Source rule:** D-02 requires each exact file revision to retain uploader/time and not be overwritten by later uploads. Controlled Evidence owns the original metadata; Design stores a provenance snapshot when it binds the exact version.
- **Persistence:** Add nullable provenance columns for compatibility with existing revision rows. New evidence-bound revisions must write both values from the scoped Evidence repository result in the same transaction as the revision, audit, and outbox event.
- **Access:** Only return provenance through the existing project and discipline scoped revision-history read. Do not return object locators, checksums, EvidenceRef, or file bytes.
- **Dashboard:** Show the source uploader's customer-account ID and server-recorded upload time; pending reservations show that no Evidence version is attached yet. Identity display names are not available in this slice.
- **Limits:** No upload/storage provider, access URL, CAD viewer, or Autodesk integration. Existing database rows are not backfilled without verified source metadata.
- **Evidence required:** API test proving the source uploader/time are preserved and scoped; full Laravel suite, Pint, PHPStan, contract/OpenAPI validation, web data tests, typecheck/build, and diff checks. SQLite tests do not prove MySQL migration behavior.
- **Next:** Review the candidate revision history response shape. Provider setup and file delivery remain separate dependencies.
