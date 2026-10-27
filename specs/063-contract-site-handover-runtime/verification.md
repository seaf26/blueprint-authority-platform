# Verification record

Date: 2026-10-26. Local only; no deployment, push, merge, or provider activation.

- Focused `ContractSiteHandoverTest`: 3 tests, 44 assertions passed.
- Full API suite: 239 tests, 1,488 assertions passed.
- PHPStan: 0 errors.
- Pint: passed for changed Contracts PHP and route files after import formatting.
- Dashboard data tests: 35 tests passed.
- Web typecheck: passed.
- Web foundation tests: 45 tests passed.
- Next.js production build: passed; the project overview route compiled for server rendering.

Acceptance evidence confirms current role and exact-version checks, project/contract scoped reads, idempotency behavior, and Site unlock after three signoffs while programme remains `PendingApproval`. The suite does not verify the missing attachments, revision workflow, legal signature method, accepted-LOA contract activation, or handover dashboard actions listed in `tasks.md`.

## Contract-scoped handover attachments — 2026-10-26

- Added `contract_site_handover_attachments` as append-only exact-version links to ControlledEvidence. ControlledEvidence upload references now support an exact contract scope in receipt replay, metadata, and persistence.
- An appointed Resident Engineer can upload one file per idempotent command only while the contract and handover version are current and before any designated signer signs. The upload rechecks authority inside the metadata transaction, records contract-scoped evidence, increments the contract record version, and writes audit/outbox events atomically.
- Authorized handover reads return filenames, MIME types, uploader account, exact FileVersion IDs, and timestamps. They do not return storage locators or checksums.
- Same-origin Next.js BFF upload and dashboard controls use the server-side session plus CSRF/origin checks. The UI exposes the action only to the designated Resident Engineer before sign-off begins.
- Full MySQL API suite: 270 tests, 1,765 assertions passed. Focused `ContractSiteHandoverTest`: 4 tests, 64 assertions passed. PHPStan: 0 errors. Pint: passed.
- Web foundation tests: 68 passed; TypeScript typecheck passed; targeted Biome passed; production build passed and includes the upload BFF route and handover page.
- OpenAPI lint passed all 9 documents with five existing warnings. Phase integration contract tests passed 8/8. `git diff --check` is recorded after final edits.
- Contract activation from accepted LOA, handover revision/change handling, official signature-method validation, and Site IR/inspection remain open. This does not mark BA-M11/BA-M12 complete.

## Handover revision and dashboard update — 2026-10-26

- Corrections now create a new immutable handover revision while preserving the earlier revision and signatures. The current version has no inherited signatures; Site is locked until all three designated parties sign that exact version.
- The designated Resident Engineer can submit a correction through the same-origin dashboard BFF. The request includes the current contract record/business versions, current handover version, and stable command ID. The server checks session, trusted origin, CSRF, current grant, exact contract scope, and optimistic versions.
- Focused MySQL `ContractSiteHandoverTest`: 5 tests / 100 assertions passed. Full MySQL API suite: 271 tests / 1,798 assertions passed. PHPStan: zero errors. Pint: passed.
- Web revision and dashboard-data tests: 61 passed; full web foundation suite: 71 passed; BFF session/CSRF tests: 7 passed. TypeScript typecheck, production build, Biome, and `git diff --check` passed.
- OpenAPI lint validated all 9 documents with 6 existing warnings. The full contracts test suite has 3 unrelated existing failures involving Contracts example/schema `record_version` drift (365 tests, 362 passed); this revision did not change that drift.
- BA-M11 remains unverified and incomplete. Contract activation, handover creation UI, Site IR/inspection, and legal signature-method validation remain open. No push, merge, deployment, or provider activation occurred.
