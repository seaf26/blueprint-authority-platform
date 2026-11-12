# Tender preview seed child-row idempotency checkpoint

## Finding addressed

Independent review identified that several immutable child rows in the local Tender preview seeder were skipped merely because a natural key existed. A conflicting existing child could therefore remain in place without an explicit seed failure.

## Change

`LocalTenderModulePreviewSeeder` now uses fail-closed child helpers for both the retained awaiting-review Contractor and the isolated qualified bidder:

- Addendum recipients validate deterministic ID, addendum, Tender, project, and company scope.
- Qualification evidence validates deterministic ID, attempt, evidence kind, file version, and exact evidence-reference payload; an alternate file occupying the same attempt is rejected before insertion.
- Draft evidence validates deterministic ID, draft, envelope, file version, command ID, and exact evidence reference; a duplicate draft file with another envelope is rejected.
- Draft team members validate draft, name, role, CV file/version, and command ID; an alternate row for the same draft/CV is rejected.
- Sealed evidence validates deterministic ID, receipt, envelope, file version, and exact evidence reference; a duplicate sealed-bid file with another envelope is rejected.
- Sealed team members validate receipt, Tender/project/company scope, bid version, name, role, and CV file/version; an alternate receipt/CV row is rejected.
- Existing controlled-file checks now also validate media type, company/Tender/contract scope, owning business version, and replacement state before child rows can accept a file reference.

Matching existing payloads remain idempotent: each helper returns without writing. Any mismatched natural-key or alternate deterministic-ID payload raises a `RuntimeException` before a replacement or follow-on child is created.

## Paths

- `apps/api/database/seeders/LocalTenderModulePreviewSeeder.php`
- `apps/api/tests/Unit/Tender/LocalTenderSecondBidderPreviewSeederSafetyTest.php`

## Regression

Extended the unrun source-level regression with assertions covering the exact natural-key lookups and payload comparisons for qualification evidence, recipients, draft evidence/team, and sealed evidence/team. It also asserts the conflicting sealed-team branch raises the fail-closed exception.

## Boundaries and deferred verification

- No production API, Tender submission behavior, opening workflow, financial record, preview-login/Web file, or task status was changed.
- No seeder, unit test, database, Redis, browser, build, lint, typecheck, or contract suite was run.
- Completed `php -l apps/api/database/seeders/LocalTenderModulePreviewSeeder.php` and `php -l apps/api/tests/Unit/Tender/LocalTenderSecondBidderPreviewSeederSafetyTest.php`; both reported no syntax errors. Completed scoped `git diff --check` over these paths and this report with no output.
- This is source hardening only. Executed matching-rerun and conflicting-child database cases remain deferred to the bulk verification pass.

Tender and related tasks remain open; this checkpoint does not claim completion.
