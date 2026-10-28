# Design Comment Queue and Dashboard Plan

**Goal:** Let the assigned Owner Reviewer and Consultant Engineer find and act on comments through authenticated project pages.

1. Add a scoped API list and assignment-aware detail access. Write denial tests first for foreign project, unassigned reviewer, and Engineer without current action/appointment.
2. Publish the queue response schema and aggregate OpenAPI operation, then validate it against a synthetic fixture.
3. Add typed server-side dashboard data loaders and authenticated BFF routes for comment mutations.
4. Add a shared-component inbox and detail view. Show only actions available to the current account, and send every mutation through the server boundary to the API.
5. Run API and contract gates, then web tests, lint, type check, and production build. Record exact outcomes and unresolved gaps.

**Constraints:** preserve existing local work, use approved Design decisions, keep private files inaccessible, no notification delivery, no deployment or publishing, and await Seaf's review before the slice is marked Done.
