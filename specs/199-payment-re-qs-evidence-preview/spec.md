# Payment RE review: exact QS decision evidence preview

## Status

Implementation source added; verification is intentionally deferred to the coordinated bulk pass. This spec does not close F-02, F-05, or W-05.

## Goal

Allow the currently authorized Resident Engineer to inspect the exact private files attached to each QS line decision while reviewing a pending Contract IPC claim. Preview must be available inside the existing bilingual RE certification queue and must not expose unrelated files or storage metadata.

## Current sources and synthetic data

- Current claim and line source: `payment_ipc_claims`, `payment_ipc_claim_lines`.
- Exact evidence references: `payment_ipc_claim_qs_line_decisions.evidence_refs`, tied to `claim_id`, `claim_line_id`, and `target_business_version`.
- Immutable file metadata: `controlled_file_versions`; expected owner tuple is project, Contract, `ipc-claim-line`, exact line ID, claim business version, and `ipc-qs-decision` evidence kind. `scope_company_id` must match the uploader company and Tender scope must be absent.
- Private bytes and checksum: the existing ControlledEvidence private object store and metadata table; no public path or storage locator is returned to the browser.
- Reviewer identity: the synthetic currently appointed RE fixture and active Contract scoped `payments.ipc.re-certify` grant already created by the Payments feature-test setup in `apps/api/tests/Feature/Payments/CertifyIpcQuantityTest.php` (`seedSubmittedClaim`). Do not add plaintext preview passwords or real-user fixtures.
- UI locale: existing project/account locale fixture path and `siteInspection` bilingual preview strings; evidence content and technical IDs retain their natural direction.

## Acceptance criteria

1. RE queue returns claim-line IDs and only unique, valid FileVersion IDs from the current exact QS line decision; unrelated QS/Owner queues do not gain these properties.
2. Every byte request rechecks authenticated account, current RE permission and appointment, pending claim queue membership, active Contract, completed current handover, exact QS line decision reference, and immutable ControlledEvidence owner tuple.
3. Guessed IDs, a file from another project/Contract/company/line/version, a replaced version, a non-QS evidence kind, revoked authority, or a claim no longer pending all produce the same non-disclosing not-found result.
4. Successful streams use the existing private byte store and checksum verification, exact numeric Content-Length, `nosniff`, private no-store headers, and start/completion audit records. A failed or interrupted stream is not recorded as complete.
5. English and Arabic RE review screens provide an in-page preview and open/download fallback for each exact pinned file. Loading, unsupported, and failed states use localized existing preview copy.
6. The web adapter rejects malformed identifiers and incomplete or public/cacheable stream responses.
7. Regression sources cover exact queue projection, private stream response validation, scoped FileVersion lookup, guessed/stale/cross-scope denial, and audit behavior. Execute only during bulk verification.

## Explicit boundaries

No claim or QS decision mutation, payment amount, financial envelope, entitlement, grant, email, external file provider, bulk export, or payment effect is introduced. The change does not change payment eligibility or close a parent task without full task acceptance and review.
