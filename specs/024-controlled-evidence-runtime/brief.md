# Task 024 — Controlled Evidence exact-version metadata runtime

**Status:** local implementation slice for owner review; no user acceptance yet.

## Goal

Persist immutable FileVersion metadata in MySQL and expose an internal read-only lookup keyed by the exact application `evidenceRef.fileVersionId`. This gives Design and later phase services a source for resolving public FileVersion selectors into full internal EvidenceRef pins.

## Contract authority

- `contracts/schemas/controlled-evidence.schema.json` — FileVersion metadata fields.
- `contracts/schemas/workflow-common.schema.json` — immutable EvidenceRef, ScopeRef, and BusinessVersionRef.
- `contracts/fixtures/controlled-evidence.fixture.json` — synthetic examples only.
- `specs/019-controlled-evidence-contracts/spec.md` — approved boundaries and non-goals.

## In scope

- Evidence-owned FileVersion table/model with a distinct opaque metadata ID and UUID `fileVersionId`.
- Required project scope and optional company/contract/tender scope.
- Full exact EvidenceRef pins, uploader attribution and original/replacement correction metadata.
- Read-only repository lookup by exact FileVersion UUID.
- Focused tests for exact version resolution, immutable pin fields, missing IDs, and safe separation from storage locators.

## Out of scope

- Upload/write APIs, blob storage, bucket/key/URL fields, download or viewing endpoints, Autodesk, signed links, provider credentials, retention/deletion, permissions, recipient notifications, and Design workflow routes.
- Manifest/assets/conversion runtime. They require separate, reviewed slices.
- No inference that lookup authorizes a caller or that metadata means file bytes exist.

## Checks

- TDD focused Laravel feature tests.
- Full API tests, Pint, PHPStan, and `git diff --check`.
- SQLite-backed verification only unless a disposable MySQL service is explicitly configured.

See `verification.md` for the observed results and current limitations.

## Next

After owner review, connect this internal resolver to a Design drawing command only after Design command authorization and evidence membership are implemented and tested. File upload/provider work remains a separately reviewed task.
