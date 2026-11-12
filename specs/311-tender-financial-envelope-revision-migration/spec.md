# Tender financial-envelope revision migration

## Scope

Allow immutable encrypted financial-envelope revisions per Tender bid draft while retaining the foreign key from every envelope to its draft.

## Requirements

- Replace the original one-envelope-per-draft unique index with the non-unique revision-history index on `(draft_id, created_at)`.
- Drop and recreate the named draft foreign key around the unique-index removal so MySQL can safely change the supporting index.
- Make the migration safe to retry after a partial DDL run: it must restore a missing foreign key and avoid duplicate columns or indexes.
- Keep envelope payloads encrypted and immutable; this schema change does not expose, decrypt, open, or compare prices.

## Regression coverage and verification

`apps/api/tests/Feature/Tender/TenderFinancialEnvelopeRevisionSchemaTest.php` asserts the history index exists, the former draft-only unique index is absent, and the exact draft foreign key remains. It also simulates a partial DDL outcome with the foreign key missing, reruns the migration, and asserts that the FK is restored. Run it with the serialized MySQL lifecycle suite and migration cycle during the coordinated bulk pass. The previous hosted API run `43184250284` failed in the pre-fix migration while removing the index; no local test or migration command was run for this fix.

## Status

Migration repair and regression sources, including the partial-DDL retry case, are present. Verification is deferred; T-04 remains open.
