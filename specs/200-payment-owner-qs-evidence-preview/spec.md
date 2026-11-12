# Payment Owner review: exact QS decision evidence preview

## Status

Implementation source is present; verification remains deferred to the coordinated bulk pass. This slice does not close F-03 or W-05.

## Goal

Let an authorized Owner CEO or Finance reviewer inspect the exact QS evidence pinned to a line decision before issuing an unpaid instruction or recording an Owner dispute. Keep this read scoped to claims currently pending the Owner's decision.

## Sources and synthetic identity

- Pending claim/line source: `payment_ipc_claims`, `payment_ipc_claim_lines`, current QS decision, RE certification, and `payment_ipc_claim_qs_line_decisions.evidence_refs`.
- Exact file source: immutable `controlled_file_versions`, owned by the same project, Contract, `ipc-claim-line` ID and claim business version, uploaded by the scoped company and marked `ipc-qs-decision`.
- Bytes: existing checksum-verifying private ControlledEvidence object store. The browser receives FileVersion IDs only, never storage locators/checksums.
- Authorization: the exact currently pending Owner queue under `ipc.owner-approve` and current Contract scope. The existing synthetic Owner CEO/Finance identities and grants in `CertifyIpcQuantityTest::seedSubmittedClaim` are the regression source; the integration case must create only a synthetic operational entitlement as needed. No live login credentials are added.
- Locale: existing project-locale resolution and bilingual Payments/site preview copy.

## Acceptance criteria

1. The pending Owner queue returns the exact claim-line ID and unique QS evidence FileVersion IDs from the current claim-version QS line decision only.
2. Owner download authorization is evaluated independently from RE authorization. Each request rechecks the current Owner queue, current User-to-CustomerAccount mapping, Owner role/grant, active Contract and completed current handover.
3. The FileVersion must be explicitly pinned to that exact line decision and match immutable project/Contract/line/business-version scope, uploader-company consistency, original lifecycle, no replacement link, and `ipc-qs-decision` evidence kind. Guessed, stale, cross-company/project/Contract/line/version, replaced, unrelated, revoked, or no-longer-pending files use a non-disclosing not-found result.
4. Successful bytes stream from the checksum-verified private object store with exact numeric Content-Length, `nosniff`, private no-store headers, and Payments audit start/completion events. A failed or incomplete stream is never audited as completed.
5. Owner queue previews each pinned file in place with localized loading, unsupported, failure, and open/download fallback states in English and Arabic.
6. API/OpenAPI, route inventory, BFF parser/types, and regression sources agree. Regression coverage includes authorized bytes, guessed-ID denial, revoked Owner grant denial, exact owner scope, and no audit for denied requests.

## Implemented source in this coding batch

- The Owner pending-claim repository and queue project exact current-version QS line evidence IDs.
- Owner evidence streaming uses Owner queue authorization independently of the RE queue, then reuses exact FileVersion scope, checksum validation, stream headers, and audit handling.
- Added an Owner-only stream route, aggregate and phase OpenAPI shape, route inventory entry, strict web queue parsing, authenticated same-origin BFF stream, and in-page localized `SiteEvidencePreview`.
- API and web regression sources cover exact IDs, authorized bytes, malformed queue evidence, guessed-file denial, and revoked Owner grant denial. These sources have not been executed.

## Boundaries

No monetary amount, rate, bank evidence, transfer, paid status, new grant, entitlement, Owner decision, claim mutation, email, bulk export, or real provider effect is introduced. Existing financial-envelope protection and sealed tender prices are untouched.
