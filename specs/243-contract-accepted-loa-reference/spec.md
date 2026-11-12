# M-04/M-05 — accepted Letter of Award reference guard

## Scope

The Contracts module consumes an accepted LOA reference stored on the exact Contract. It does not issue, accept, sign, or verify the legal effect of an LOA. Programme draft/source operations and Site handover creation must fail closed when that stored reference is malformed or names an unrelated record type.

## Current source contract

- Contracts phase examples identify the accepted record as `letter-of-award`.
- The existing Tender runtime uses `tender.loa` for its LOA record.
- Both identifiers are recognized as the two existing representations of this cross-module source. This guard introduces no new record type, business version, or acceptance authority.
- A valid reference has a recognized record type, UUID record ID, and positive integer business version. Camel-case and snake-case wire keys are accepted; if both forms are present, they must agree.

## Implementation

`AcceptedLetterOfAwardReference` is the shared fail-closed parser used by Contract programme draft validation, programme source upload, and Site handover creation. Malformed JSON, unrelated record types, invalid IDs, non-integer versions, nonpositive versions, and conflicting key aliases do not create files, receipts, programme revisions, handovers, commands, audits, or outbox events.

## Regression sources

- `apps/api/tests/Unit/Contracts/AcceptedLetterOfAwardReferenceTest.php` covers malformed JSON, both established record names, invalid IDs/versions, unknown types, and conflicting aliases.
- `apps/api/tests/Feature/Contracts/ContractProgrammeSourceDeliveryTest.php` covers an unrelated record type and a string business version without creating upload receipts, audits, or outbox events.
- `apps/api/tests/Feature/Contracts/ContractSiteHandoverTest.php` covers an unrelated record type and verifies no handover or command is recorded.
- Existing valid `tender.loa` fixtures continue to exercise the Tender runtime representation. Contracts public examples continue to use `letter-of-award`.

## Verification status and boundaries

Regression sources are added but have not been run. No test, validator, migration, lint, type check, build, browser walkthrough, or database command was run for this coding checkpoint. M-04/M-05 remain open pending the coordinated bulk pass, independent review, and Owner review. LOA issuance/acceptance, contract activation policy, signatures, and legal effect remain out of scope.
