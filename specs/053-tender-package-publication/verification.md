# T-01 / BA-T01 — Independent verification

**Status:** Local implementation reviewed and verified on `feature/dashboard-login-action-gates` at baseline `eacc924a9a18b895b1e87480dfb3854ac8e0a690`; **not ready for Owner review as an accepted Tender contract**. No commit, push, merge, deployment, provider activation, notification, payment, or browser use occurred.

## Independent finding fixed

- The HTTP and OpenAPI contract define `Idempotency-Key` as an opaque 3–128-character string, while the initial Tender migration persisted it as UUID columns. This would reject valid non-UUID retry identities in MySQL even though SQLite-focused tests accepted them.
- `2026_10_26_090000_create_tender_package_publication_tables.php` now stores both receipt references as `string(128)`. The Tender replay test explicitly persists the opaque key `tender-replay-101`.

## Evidence

- `composer test -- tests/Feature/Tender/TenderPackagePublicationTest.php`: passed, 7 tests and 65 assertions. It covers authorised issuance; all five missing and all five stale freeze denials; no issued/audit/outbox/receipt effects for blockers; exact seven FileVersion IDs; immutable issued package and manifest database triggers; retry replay and changed-payload conflict; project and foreign-company denial; and audit/outbox writes.
- Full API suite, split only to remain within the local command response limit: passed, 164 tests and 1,037 assertions total.
  - `php artisan test tests/Unit tests/Feature/Foundation tests/Feature/IdentityAccess tests/Feature/Projects tests/Feature/ControlledEvidence`: 76 tests, 253 assertions.
  - `php artisan test tests/Feature/Design tests/Feature/Tender`: 81 tests, 747 assertions.
  - `php artisan test tests/Feature/ExampleTest.php tests/Feature/PassportGrantFlowTest.php`: 7 tests, 37 assertions.
- `composer run format:check`: passed.
- `composer run analyse`: passed, 0 errors.
- Isolated SQLite migration `migrate`, latest Tender rollback, then reapply: passed. The temporary database was outside the repository.
- `node scripts/validate-tender.mjs`: passed: `Tender contract validation passed: proposed schemas and synthetic deterministic facts are coherent.`
- `node scripts/validate-contracts.mjs`: failed only with:
  - `pl-01-coverage: PL-01: evidence EV-TENDER/BA-T09#1 has a stale or fabricated API operation`
  - `pl-01-coverage: PL-01: evidence EV-TENDER/BA-T09#3 has a stale or fabricated API operation`
  - `pl-01-coverage: PL-01: evidence EV-TENDER/BA-T09#4 has a stale or fabricated API operation`
- Those failures are **not pre-existing relative to `eacc924`**. At that baseline, `contracts/openapi/phases/tender.yaml` hashed to the evidence-pinned `5a4d221821ec3bee15f63b53e1e99a4259db69d0198af04f59179600d6c64705`. T-01 adds its proposed route to that same file, changing its whole-file hash to `3460518078249a36770fc0efacced80d4dd0a2071985b2efa892eb440de6cf4e`; the three sealed-bid operations themselves remain present. Updating the accepted evidence pin requires separate authority/review and is not a T-01 runtime change.
- `node --test scripts/validate-contracts.test.mjs` did not complete after more than one minute of CPU execution on local Node 20 and was stopped; no result is claimed.
- `npm run lint:openapi`: passed for 9 documents. The existing health operation warning remains: no 4xx response.
- `git diff --check`: passed.

## Review conclusions and limits

- Publication takes the project row, all five Design discipline rows, matching exact freeze rows, and selected controlled FileVersion rows under the Tender transaction. The project lock serializes Tender package numbering within a project; the Design package locks prevent its normal freeze/change path from racing a publication. MySQL lock and deadlock behaviour was not exercised: Docker/MySQL is unavailable locally.
- Tender writes only Tender-owned tables plus the shared Foundation `outbox_messages`; it does not write Design, Projects, Controlled Evidence, or Identity Access tables.
- Existing issue and pinned manifest rows have database immutability triggers. Addendum/bid intake/bidder-read routes are outside this accepted T-01 slice and were not implemented or claimed.
- Current actor, project-scoped grant, phase restriction, selected role, owner-company identity, and a second in-transaction authority read are enforced. The required specific tender-preparer/publisher separation-of-duties rule cannot be enforced: neither the approved/proposed command nor an authoritative persisted tender-preparer relation identifies the preparer. The brief records this as owner-review-pending.
- The proposed OpenAPI route intentionally permits only proposed BOQ/conditions/penalty facts. It has no response body schema and its JSON-schema companion uses a different camelCase shape; Owner approval is needed before claiming a single accepted public contract.
- Because the all-contract validator is red after the route changed, MySQL integration/concurrency was not run, and the authoritative preparer relation is absent, this slice remains awaiting contract governance decisions and is not ready for Owner acceptance.

## MySQL integration recheck (2026-10-26)

- The full Laravel suite now runs with the MySQL driver by default. Local execution uses a dedicated ignored `blueprint_authority_platform_test` schema; CI already provisions MySQL and overrides the schema/user for its service.
- `composer test`: **190 tests, 1,149 assertions passed** against MySQL. The application database remains a separate schema and is not used by test resets.
- MySQL exposed a Design revision status width mismatch (`pending-ceo-approval` did not fit in 16 characters) and JSON object-key reordering in immutable freeze snapshot comparisons. The revision status column is now 32 characters; snapshot comparison sorts object keys recursively while preserving list order.
- Two assertions were made database-engine independent: scoped grant JSON persistence is checked through the Eloquent-cast values, and transmittal response fields are compared individually. The denied foreign drawing command now checks that the outbox row count does not change rather than querying a non-existent `causation_id` column.
- Focused MySQL recheck of Design freeze readiness, transmittal draft retry, and scoped Design grant persistence: **3 tests passed**.
- These checks establish local MySQL behavior for the current tests. They do not resolve the accepted/proposed Tender contract gap, verify multi-connection concurrency, or mark this slice accepted or complete.
