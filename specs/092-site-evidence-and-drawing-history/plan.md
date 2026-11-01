# Implementation plan

**Status:** implementation and independent local verification complete; owner review pending.

1. Reuse the Site evidence preview in RFI history, daily progress report history, and completed meeting-action evidence, pointing only at existing protected BFF download routes.
2. Add an actor-scoped, read-only Contractor drawing-series history projection for prior negative reviews, using current Contract/handover and the existing discipline submission scope.
3. Expose the projection through a scoped API read, OpenAPI contract, authenticated BFF route, and small dashboard section; never let the browser define series membership.
4. Add focused regressions for protected preview wiring and drawing history authorization, consumed-parent visibility, exact version links, and no mutation.
5. Run focused checks and obtain independent review; record owner review as pending.
