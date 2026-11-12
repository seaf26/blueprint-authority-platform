# Site inspection queue: user-selected display order

## Scope

Give an authorized Site reviewer a bilingual way to order the already-authorized inspection queue by its current adjusted due time or preserve the server's submission order. This is presentation preference only; it does not change SLA terms, deadlines, eligibility, assignment, or claim authority.

## Acceptance

1. The queue defaults to the existing server submission order.
2. The reviewer can choose “Soonest deadline”; items with no configured adjusted deadline appear last.
3. Equal deadlines use stored submission time, then the immutable inspection ID, as deterministic tie-breakers.
4. The sort control and explanatory hint are localized in English and Arabic and expose the selected state to assistive technology.
5. The queue continues to display source submission and adjusted/original deadline facts and sends no new API request or mutation when sorting.
6. The setting is in-memory for the page session and cannot change business state.

## Source and fixture

The input is the existing authenticated `GET /api/contracts/{contractId}/site-inspections` projection. It already supplies `submitted_at` and nullable `adjusted_due_at` for each currently authorized queue item. No additional fixture data, database field, permission, route, or seeded identity is needed.

## Verification

`apps/web/scripts/site-dashboard-routes.test.mjs` contains source assertions for the presentation-only sort and EN/AR labels. Do not claim runtime acceptance until the deferred web suite and authenticated bilingual Site browser walkthrough pass.
