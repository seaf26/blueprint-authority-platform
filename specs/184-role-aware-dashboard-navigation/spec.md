# W-01/W-05 — Role-aware dashboard navigation

## Goal

Show active dashboard links and command-search results that match the current authenticated company's product area. Avoid sending a Contractor into Owner-only Tender pages or an Owner into Contractor registration pages from shared navigation.

## Authority and source data

- `/api/v1/me` resolves the authenticated customer account and its current company server-side. `company_types` is returned from that account's current Company relation.
- The web parser accepts only the known company taxonomy (`Owner`, legacy `Client`, `Consultant`, `Contractor`, `Platform`) and discards unrelated identity fields such as permissions.
- Company type is a navigation hint only. It does not grant access, establish scoped roles, or replace any route/service/API authorization. All destination pages and commands continue to enforce current grants and scope.

## Navigation mapping

- Contractor: My Tenders and Browse Tenders.
- Owner / legacy Client: Prequalification review, Technical bid review, and Tender openings.
- Consultant: Technical bid review when their current scoped appointment/grant permits it; company type only makes the link discoverable.
- Platform: Tender setup administration.
- Owner / Client, Consultant, and Contractor: Site command center.
- Projects, account settings, and company billing remain available in the shared shell; their exact project/contract/company grants remain enforced at the destination.
- Multi-type companies receive the union of the matching navigation sets. Unknown or missing type context fails closed for type-restricted links.
- Sidebar and command search must consume the same filtered menu so hidden links cannot reappear through search.

## Acceptance criteria

1. The `/api/v1/me` contract and response contain current `company_types` without exposing grant/permission data.
2. The dashboard shell passes current parsed company types to both sidebar and command search.
3. The menu filters each restricted item by its declared company-type audience and removes empty groups.
4. Arabic/English labels, RTL placement, existing project links, keyboard search, and account actions are preserved. Active direct sidebar links and submenu links expose the current page to assistive technology with `aria-current="page"`; submenu and legacy route aliases stay active on nested routes using path-boundary matching without matching sibling path prefixes. Expanded submenu state follows pathname changes while allowing manual toggling between navigations. Sidebar text alignment, action/badge placement, header toggle spacing, and expandable-group chevron direction use logical or direction-aware styles so Arabic RTL renders naturally while the sidebar remains on the right.
5. Company type never acts as authorization. Existing denied, inaccessible, and unavailable page states continue to protect all operations.
6. Deferred regression coverage checks the API shape, parser allowlist, the menu mapping, and shared sidebar/search filtering. Later bulk verification includes API/OpenAPI checks and authenticated Owner, Contractor, Consultant, and Platform navigation walkthroughs in English and Arabic.

## Boundaries

- No permissions are added or broadened; no endpoint or workflow authorization changes.
- No task becomes Done from this navigation improvement. W-01/W-05 remain open until the full workflow acceptance and bulk verification pass.
- Test, lint, typecheck, build, and browser checks are intentionally deferred to the coordinated bulk pass.
