# T-06 — Deferred Tender award boundary

**Task:** Keep Tender’s post-opening assessment, recommendation, award, LOA, and Contract-handoff boundary non-operational until a separately approved secure financial-opening and price-review design exists. Correct only a user-facing statement that still implied an active recommendation action.

**Authority:** [Tender Review and Award](../111-tender-review-award/spec.md), [deferred recommendation runtime](../149-disable-deferred-tender-recommendation-runtime/spec.md), Tender OpenAPI technical-assessment operations, and [Tender contract verification](../006-tender-contracts/verification.md). The 2026-10-30 PL-14 scope correction overrides older fixture-only T-06 award/LOA model material.

## Current behavior and demonstrated gap

The active Tender runtime exposes only technical assessment, sealed-bid intake, scoped technical/CV reads, clarifications, addenda, and attendance configuration. It has no public or same-origin route for financial opening, price comparison/ranking, recommendation, award, LOA, acceptance, or Tender-to-Contracts handoff. The legacy recommendation URL is authenticated but non-interactive: it calls no API and exposes no persisted recommendation data. Existing source regressions assert that the removed routes/workspace remain absent.

The route’s English and Arabic metadata descriptions still say the user can “prepare and review” a committee recommendation. That wording contradicts the non-interactive page and approved T-06 deferral. It can misrepresent an unavailable workflow to browser users and search metadata consumers even though no command is exposed.

## Acceptance for this implementation checkpoint

1. English and Arabic recommendation-page metadata accurately states that committee recommendation, approval, award, LOA, and Tender-to-Contracts handoff are unavailable in the current phase pending a separately approved secure financial-opening and price-review design.
2. The legacy page remains an authenticated, localized, non-interactive explanation only. It makes no BFF/API request and does not retrieve or expose recommendation, bid-price, financial-envelope, comparison, award, LOA, acceptance, or Contract-handoff data.
   - `generateMetadata()` derives language from the account locale cookie only and must not call the Tender evaluation queue or project-detail BFF helpers.
3. No Tender API route, same-origin route, BFF adapter, OpenAPI operation, database schema, fixture shape, authorization grant, seed record, email action, signature action, or financial-open/comparison behavior is added or changed.
4. Existing technical assessment, sealed-envelope confidentiality, clarification, addendum, team/CV, and opening-attendance behavior remains untouched.

## Dependencies, synthetic data, and owned files

- Runtime boundary: `contracts/openapi/phases/tender.yaml`, Tender API route registry, existing technical-assessment workspace, and the non-interactive legacy recommendation page.
- Existing regression: `apps/web/scripts/tender-technical-recommendation-routes.test.mjs`, extended only to protect the truthful localized metadata boundary.
- Offline synthetic evidence: `contracts/fixtures/tender.fixture.json` contains historical synthetic T-06 comparison/recommendation/LOA facts for contract modeling only. It is not reachable from any runtime route and must not be used to seed or expose an award workflow.
- Local browser roles remain the existing guarded preview role map: **Owner** when a synthetic local owner identity is configured, plus synthetic **Contractor**. Neither gains an award/LOA role, grant, data, or credential from this slice; password values remain private environment configuration.

Owned files:

- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/evaluation/recommendation/page.tsx`
- `specs/170-t06-deferred-award-boundary/spec.md`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/tender-technical-recommendation-routes.test.mjs`

## Unresolved decisions and explicit boundaries

- Secure financial-envelope opening, decrypted-file custody, opening authority/quorum, price extraction and arithmetic, comparison/ranking/tie rules, recommendation preparation, approval authority, LOA terms/delivery/acceptance, signature, and Tender-to-Contracts handoff all require future approved contracts.
- Email delivery, provider choice, payment, deployment, and real financial/legal effects remain out of scope.
- The offline Tender fixture must not be mistaken for approved runtime data or a reason to reactivate removed award routes.

## Deferred bulk verification

Per the active implementation-batch instruction, do **not** run tests, lint, typecheck, build, browser walkthroughs, seed commands, API checks, OpenAPI validation, contract validation, or diff checks now. The later bulk pass must run:

1. The deferred-recommendation web source regression, confirming no routes, BFF adapters, active workspace/link, fetch, or misleading active-workflow metadata remains.
2. Tender API route and feature checks confirming recommendation/award/LOA routes remain absent and no state/audit/outbox write is reachable through public APIs.
3. Tender OpenAPI and aggregate route-inventory validation, including checks for financial envelope, price, ranking, recommendation, award, LOA, and handoff exposure.
4. Web lint, typecheck, production build, and authenticated English/Arabic browser checks of the legacy direct URL using only the existing synthetic preview roles.

T-06 remains open pending the future security/product decisions, deferred bulk verification, and Owner review.
