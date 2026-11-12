# Active dashboard module loading fallback

## Scope

Show an immediate, shared loading state for the active Projects, Site, and Tender dashboard route groups while their page data loads. Reuse the adopted dashboard shell's Card and semantic theme tokens. Inherited demo dashboards are out of scope.

## Acceptance

1. The active `/dashboard/projects`, `/dashboard/site`, and `/dashboard/tenders` route groups expose a loading boundary for child pages without a more specific loading file.
2. The fallback uses the account's `ba_locale` because route loading components receive no route parameters; it sets the corresponding `lang` and direction.
3. The fallback exposes `role="status"` and `aria-busy="true"`, and contains no project, contract, Tender, company, file, or financial values.
4. Existing nested loading components remain authoritative for their more specific routes.
5. No business workflow, API, authorization, or legacy-demo behavior is changed.

## Limitations

The dashboard layout performs its own session and account checks before rendering children. This route-level boundary covers child page loading after the layout has rendered; it does not replace or claim to cover layout-level authentication latency.

## Regression and verification

- `apps/web/scripts/dashboard-module-loading.test.mjs` characterizes route-group delegation, localized account fallback, semantic loading state, and absence of scoped record values.
- Run the source regression, web lint/typecheck/build, and authenticated EN/AR walkthrough for Projects, Site, and Tender during the coordinated bulk pass. Check that existing nested loaders still render for their owned routes.

## State

Implementation source and deferred regression are added. W-01–W-05 remain open until the full browser and accessibility acceptance pass.
