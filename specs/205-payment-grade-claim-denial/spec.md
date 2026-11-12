# Payment claim denial for non-claimable Site grades

## Purpose

Give the Contractor a clear reason when an exact, current Site accepted-quantity record belongs to the active Contract but has Grade C or D. Keep stale, foreign, guessed, and otherwise mismatched references indistinguishable from a source conflict so the response cannot reveal other projects' records.

This is a narrow F-01/W-05 slice. It does not make Grade C/D quantities payable, change Site grades, decide NCR closure, certify a claim, or calculate money.

## Existing source of truth

- API command: `POST /api/v1/contracts/{contractId}/payment-ipc-claims`.
- Source service: `apps/api/app/Modules/Payments/Services/SubmitIpcClaim.php`.
- Site interface and source record: `SiteAcceptedQuantityForPaymentReader` and `SiteAcceptedQuantityForPayment`.
- HTTP mapping: `SubmitIpcClaimController`.
- Web session adapter and same-origin route: `apps/web/src/server/auth/dashboard-data.mjs` and `apps/web/src/app/api/contracts/[contractId]/payment-ipc-claims/route.ts`.
- Contractor UI and EN/AR copy: `contractor-ipc-claims.tsx` and `apps/web/src/lib/i18n/dashboard-locale.ts`.
- Shared behavior references: BA-F01 AC2 in `01_Requirements/Blueprint_Authority_User_Stories.md`; runtime notes in `specs/009-payments-closeout-contracts/verification.md`.

## Synthetic acceptance identity and data

The isolated API feature regression uses `User::factory()` and creates its own synthetic records; it does not depend on a seeded password or real account:

- Contractor company `93100000-0000-0000-0000-000000000001`.
- Owner company `93100000-0000-0000-0000-000000000002`.
- Project `94100000-0000-0000-0000-000000000001`.
- Active Contract `95100000-0000-0000-0000-000000000001`, awarded to the synthetic Contractor, with exact current completed handover.
- Customer account `96100000-0000-0000-0000-000000000001`, mapped to the generated user and carrying a current contract-scoped `contractor-site-engineer` grant for `payments.ipc.submit`.
- Accepted quantity references `99500000-0000-0000-0000-000000000004` (Grade C) and `99500000-0000-0000-0000-000000000005` (Grade D) are synthetic, current, and scoped to that Contract and Project.

The regression is `apps/api/tests/Feature/Payments/SubmitIpcClaimTest.php`. The web adapter uses a synthetic authenticated session fixture in `apps/web/scripts/dashboard-data.test.mjs`; localized source assertions live in `apps/web/scripts/payment-dashboard-localization.test.mjs`. These are test identities, not login credentials for the local browser.

## Acceptance

1. For a current authenticated Contractor with the exact Contract grant, an exact accepted-quantity reference whose Site source is scoped to the active Contract and Project and has grade C or D returns HTTP 422 with `SITE_GRADE_NOT_CLAIMABLE`.
2. The Contractor receives localized English and Arabic guidance: Grade C requires correction and reinspection; Grade D requires completion of the NCR workflow.
3. Before this rejection, no IPC claim, command receipt, audit row, or outbox event is created.
4. Grade A/B eligibility and Grade B condition preservation remain unchanged.
5. A missing source, foreign Contract/Project, stale Contract business version, invalid Grade B condition, or mismatched evidence does not reveal why the source failed; existing generic conflict/denial behavior is retained.
6. Unknown 422 codes remain generic in the web UI; server error text is never forwarded to the Contractor.

## Deferred gates and verification

This spec does not authorize reopening prices, payment calculation, certification, transfer, or changing Grade D/NCR policy. Existing tests, web source regression, lint, typecheck, OpenAPI/route validation, and bilingual browser acceptance are deferred to the project's coordinated bulk verification. The implementation remains unverified until those checks and independent review pass.
