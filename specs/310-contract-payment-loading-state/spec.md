# Contract payment workspace loading state

## Scope

Show an immediate localized loading state while the authenticated Contract Payments route resolves project, Contract, and payment workspace data.

## Requirements

- Resolve the temporary loading locale from the account's `ba_locale` preference and render correct `lang` and LTR/RTL direction.
- Use concise payment-specific English and Arabic copy rather than the generic Projects fallback.
- Mark the region as busy and expose it as a status to assistive technology.
- Do not render claim, Contractor, payable, bank, or payment-status data before the authorized page has resolved.
- Keep all API calls, permissions, payment calculations, and workflow behavior unchanged.

## Regression coverage and verification

`apps/web/scripts/payment-dashboard-localization.test.mjs` covers the locale source, direction, busy/status semantics, localized copy, and absence of payment record fields. Run it in the coordinated Web bulk pass with lint, typecheck, build, and authenticated English/Arabic walkthroughs. The account locale is a temporary fallback because Next.js loading components do not receive route parameters; the completed page continues to apply the project's locale.

## Status

Implementation and regression source are present. Tests and browser verification are deferred; W-05 and the related Payments task remain open.
