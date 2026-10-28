# Tasks

- [x] Add nullable evidence kind and expiration-date fields to MySQL FileVersion metadata.
- [x] Include metadata in idempotent upload fingerprints and repository persistence/readback.
- [x] Preserve classification and expiry when creating an immutable replacement version.
- [x] Keep the existing Design upload request shape unchanged.
- [x] Add Tender registration-scoped evidence upload and authorization.
- [x] Persist Owner-configured accepted formats and enforce the allowlist; keep mandatory-expiry policy unresolved rather than inventing it.
- [x] Use exact FileVersion IDs for immutable prequalification attempts and receipts.
- [x] Add evaluator decisions and permitted resubmission flow (implemented and verified under `specs/060-tender-qualification-runtime`; BA-T04/T-02 remains open pending approved criteria content and review).
- [x] Connect Contractor-facing evidence upload/status and exact-version submission to the dashboard.
