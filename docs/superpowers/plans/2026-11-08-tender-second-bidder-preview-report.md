# Tender second-bidder local preview checkpoint

## Implemented path

The local-only Tender module preview retains the existing synthetic Contractor in its awaiting-review prequalification state and adds a separately identified synthetic qualified bidder.

- Distinct synthetic Contractor company, account, `.test` login identity, Tender-scoped grants, and registration.
- Current configured qualification evidence is pinned to that bidder's registration; the required evidence uses the current configuration's kinds and the new attempt has a current `Pass` decision with exact evidence references.
- The bidder is added as a recipient of the existing issued Addendum 1 and has an immutable acknowledgement for its current version.
- A named technical lead and exact CV file version are persisted with a technical-only sealed-bid receipt. The receipt has business/record version one and server-recorded time. Its `financial_envelope_id` is explicitly null; no draft financial-envelope row, ciphertext, amount, price, or commercial content is created.
- The authenticated local shortcut exposes only the synthetic `qualified-contractor` role while development/local-host/password gates remain the existing preview-login gates.
- The read repository now safely represents a nullable financial-envelope reference on an existing technical receipt. Production submission still requires its encrypted financial-envelope reference and was not changed.

## Paths changed

- `apps/api/database/seeders/LocalTenderModulePreviewSeeder.php`
- `apps/api/app/Modules/Tender/Repositories/Contracts/TenderSealedBidRepository.php`
- `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderSealedBidRepository.php`
- `apps/api/tests/Unit/Tender/LocalTenderSecondBidderPreviewSeederSafetyTest.php`
- `apps/web/src/server/auth/preview-login.mjs`
- `apps/web/src/server/auth/preview-login.d.mts`
- `apps/web/src/lib/auth/login-flow.mjs`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-bid-actions.tsx`
- `apps/web/scripts/preview-login.test.mjs`

## Assumptions

- The guarded local Tender module preview seeder is the appropriate synthetic-data entry point because it already creates the exact package, qualification configuration, documents, Addendum 1, and first awaiting-review Contractor fixture.
- `tender_sealed_bids.financial_envelope_id` is nullable by schema. This local technical-only fixture uses that existing nullable representation rather than weakening the production submission controller/service contract or inventing a financial envelope.
- Qualification evidence whose configured kind is financial is a synthetic compliance document title only; it contains no financial statement values, prices, or envelope data.

## Regression added

`LocalTenderSecondBidderPreviewSeederSafetyTest` is an unrun focused source regression. It asserts the second bidder's deterministic synthetic identity, Tender-only grants, Pass decision pins, Addendum acknowledgement, team/CV, server-timed technical receipt, nullable financial reference, and absence of financial-envelope creation or opening authority.

## Deferred checks and limitations

- Seeders, tests, lint, typecheck, build, browser, DB/MySQL, Redis, and contract suites were not run.
- No credentials were read or recorded. No browser session, local data, email, production identity, external service, opening, award, LOA, or deployment was used.
- Completed syntax checks: `php -l apps/api/database/seeders/LocalTenderModulePreviewSeeder.php`, `php -l apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderSealedBidRepository.php`, `php -l apps/api/tests/Unit/Tender/LocalTenderSecondBidderPreviewSeederSafetyTest.php`, `node --check apps/web/src/server/auth/preview-login.mjs`, `node --check apps/web/src/lib/auth/login-flow.mjs`, and `node --check apps/web/scripts/preview-login.test.mjs`; all exited successfully with no syntax errors. Scoped `git diff --check` also completed with no output.
- This does not prove the production submission command accepts a technical-only bid; it must continue to require its financial-envelope reference. The new fixture exists solely to support a safe local technical-review/receipt presentation without commercial data.

Tender and related task statuses remain unchanged and are not claimed complete.
