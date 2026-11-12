# PL-04 — Scoped record and file lookup (current runtime slice)

**Work type:** Working feature (partial implementation of PL-04)

**Goal:** Make every existing Design drawing and upload-replay lookup require the request's project and uploader scope before returning a record or file metadata. A guessed drawing, file-version, or command ID must not disclose another scope's facts.

**Source of truth:** Notion task PL-04 (P0); BA-C03 AC01, AC04, AC05; BA-C07 AC01, AC04, AC05, AC06; DEC-24. The full PL-04 acceptance criterion remains two-organisation denial coverage for records, attachments, notifications, and exports.

## Existing state

- Design drawing repositories expose `findById(drawingId)`; services compare `project_id` after retrieving the record.
- Controlled Evidence exact-version attachment queries already constrain project, uploader company, owner record, version, and original lifecycle.
- Upload idempotency currently reads receipt rows by command ID and later resolves the file version by ID alone. The service rechecks command authorization, but the repository returns cross-scope data before that check.
- The authenticated exact-file stream and same-origin BFF described in `spec.md` and the PL-04 plan checkpoint now exist for the approved, narrowly scoped Design record tuple. Other modules also have owning-workflow exact-file streams. No bulk export or signed URL is implemented, and no Autodesk/provider URL is configured.

## This slice

- Replace Design drawing ID-only lookup with a single project-and-drawing query used by read and mutation services.
- Scope upload receipt replay and file metadata resolution by project, uploader actor, and uploader company. A command-ID collision from another scope returns a generic denial/conflict without metadata; it must not disclose that scope's file version.
- Add two-scope tests proving guessed IDs do not reveal a drawing, file metadata, or receipt result; retain authorized same-scope retry behavior.
- Keep module boundaries: Design owns drawing queries; Controlled Evidence owns file metadata, exact private bytes, and upload receipts; each owning module decides record attachment and actor access.

## Explicit limits

- This is not full PL-04 completion. Cross-company denial coverage across every implemented record and file route remains incomplete. Notification attachments, bulk export, signed URLs, and Autodesk viewing/private derivatives remain unavailable and will not be invented without their approved contracts and provider decisions.
- No migrations or production/provider configuration changes are expected.
- Do not mark BA-C03, BA-C07, or PL-04 complete from these checks.

## Checks

- API tests for current-scope success, cross-project guessed drawing ID denial, cross-company guessed file-version denial, and opaque cross-scope upload-command replay.
- Full API test suite, PHPStan, Pint, relevant contract validation, and `git diff --check`.
- MySQL lock/query behavior remains unverified unless a disposable MySQL service is available.

**Status:** Current existing-record/evidence lookup slice is implemented locally and awaiting Seaf's review. PL-04 remains in progress.
