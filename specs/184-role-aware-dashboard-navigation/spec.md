# W-01/W-05 — Role-aware dashboard navigation

## Goal

Show active dashboard links and command-search results that match the current authenticated company's product area. Avoid sending a Contractor into Owner-only Tender pages or an Owner into Contractor registration pages from shared navigation.

## Authority and source data

- `/api/v1/me` resolves the authenticated customer account and its current company server-side. `company_types` is returned from that account's current Company relation.
- The web parser accepts only the known company taxonomy (`Owner`, legacy `Client`, `Consultant`, `Contractor`, `Platform`) and discards unrelated identity fields such as permissions.
- `/api/v1/me/access-grants` returns only the authenticated account's active grants and role/permission IDs. The web parser retains these fields from this dedicated endpoint; `/api/v1/me` continues to expose no grant or permission data.
- Company type and the active role-permission pairs are navigation hints only. They do not establish that a grant covers a specific destination record and do not replace any route/service/API authorization. Every destination continues to enforce current grant and exact record scope. If the current-grant projection is unavailable, permission-restricted links are hidden while shared shell navigation remains available.

## Navigation mapping

- Contractor with `contractor-contracts-manager` and `tender.register`: My Tenders and Browse Tenders.
- Owner / legacy Client with `owner-technical-evaluator` and `tender.prequalification.evaluate`: Prequalification review.
- Owner / legacy Client with an evaluator/committee role, or Consultant with `design-project-director`, and `tender.evaluation.score`: Technical bid review.
- Owner / legacy Client with `owner-procurement-manager` plus `tender.opening.configure`, or an appointed committee role plus `tender.opening.attend`: Tender openings.
- Platform with `platform-tender-operations` and `tender.setup.manage`: Tender setup administration.
- Owner / Client, Consultant, and Contractor: Site command center.
- Projects, account settings, and company billing remain available in the shared shell; their exact project/contract/company grants remain enforced at the destination.
- Multi-type companies receive the union of the matching navigation sets. Unknown or missing type context fails closed for type-restricted links.
- Sidebar and command search must consume the same filtered menu so hidden links cannot reappear through search.

## Acceptance criteria

1. The `/api/v1/me` contract and response contain current `company_types` without exposing grant/permission data.
2. The dashboard shell passes current parsed company types and current role/permission pairs to both sidebar and command search; an unavailable grant projection supplies an empty grant set.
3. The menu filters each restricted item by its declared company-type audience and, where declared, requires a matching role and permission pair from the active grant projection; empty groups are removed. Pair matching is discovery-only and exact target scope remains enforced by the destination API.
4. Arabic/English labels, RTL placement, existing project links, keyboard search, and account actions are preserved. Active direct sidebar links and submenu links expose the current page to assistive technology with `aria-current="page"`; submenu and legacy route aliases stay active on nested routes using path-boundary matching without matching sibling path prefixes. Expanded submenu state follows pathname changes while allowing manual toggling between navigations. Sidebar text alignment, action/badge placement, header toggle spacing, and expandable-group chevron direction use logical or direction-aware styles so Arabic RTL renders naturally while the sidebar remains on the right.
5. Company type never acts as authorization. Owner company-type reads are accepted by the two Tender list projections only alongside their existing Owner role, permission, owner-company, and exact-Tender scope checks. Existing denied, inaccessible, and unavailable page states continue to protect all operations.
6. Deferred regression coverage checks the API shape, parser allowlist, menu mapping, unavailable-grant behavior, and shared sidebar/search filtering. Later bulk verification includes API/OpenAPI checks and authenticated Owner, Contractor, Consultant, and Platform navigation walkthroughs in English and Arabic.

## Boundaries

- No permissions are added or broadened. The existing Tender list authorization also accepts the current `Owner` company type alongside legacy `Client`; the exact Owner role, permission, owner-company, and Tender scope checks remain mandatory.
- No task becomes Done from this navigation improvement. W-01/W-05 remain open until the full workflow acceptance and bulk verification pass.
- Test, lint, typecheck, build, and browser checks are intentionally deferred to the coordinated bulk pass.
