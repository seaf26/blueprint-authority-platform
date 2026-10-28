# Keep template demo routes out of the live dashboard

## Goal

Prevent signed-in Blueprint Authority users from opening the admin-template demo pages that show unrelated CRM, HR, payroll, finance, ecommerce, and sample-account data. Keep the adopted dashboard shell and every implemented Blueprint Authority route available.

## Current evidence

- `specs/037-dashboard-current-account/brief.md` says the product navigation exposes implemented Blueprint Authority workspaces only and that template CRM/demo routes are not product features.
- `apps/web/src/app/(main)/dashboard/default/page.tsx` is a live, server-fetched permitted-project view.
- The dashboard still contains routable sample pages such as `/dashboard/profile`, `/dashboard/finance`, `/dashboard/users`, and `/dashboard/ecommerce`; their code includes employee, payment, and customer fixtures.
- Live workflow pages currently exist under `/dashboard/projects/**`, `/dashboard/site/**`, and `/dashboard/tenders/**`. `/dashboard/billing` is a current-company subscription surface backed by the scoped `companySubscription` BFF adapter, not a template fixture page.

## Behavior

1. Known template-only dashboard route families never render their sample pages. Redirect them to the live project list and show a brief, neutral explanation that the template page is not available in Blueprint Authority.
2. The boundary matches complete first path segments, so `/dashboard/site` or `/dashboard/projects/...` cannot be blocked by similarly named words.
3. Implemented project, Site, Tender, and billing routes continue to work. Unknown routes retain the existing not-found behavior instead of being treated as a live feature.
4. The existing server-side session and API authorization remain the access controls. This route boundary does not grant or deny API permissions.
5. Keep template source files available as design/reference material; do not expose their demo data as live records.

## Out of scope

- Implementing unsupported features such as payroll, inventory, CRM, a generic user directory, general ledger, or sample profile editing.
- Changing API contracts, access grants, design tokens, navigation authority, or workflow rules.
- Deleting template components or changing the adopted dashboard shell.

## Acceptance

- Focused tests prove each known sample route family redirects and does not render its fixture content.
- Route matching is segment-safe and preserves all current product route families.
- The redirect message is clear and does not disclose account or project data.
- Web tests, targeted Biome lint, TypeScript, production build, and diff checks pass.
