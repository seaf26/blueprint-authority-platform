# Tender opening configuration draft reset

## Scope

Keep the committee/opening setup form's unsaved-navigation warning aligned with the actual difference between the current form and its persisted initial configuration.

## Behavior

- Member order and numeric attendance formatting are normalized because neither changes the saved configuration.
- Changing the chair, roster, schedule, or minimum attendance marks the form dirty.
- Returning every value to its initial persisted value clears the form's dirty marker without requiring a save.
- Saving, API authority, attendance, opening readiness, and sealed financial-envelope behavior are unchanged.
- The behavior supports both English and Arabic through the existing locale-aware form and navigation guard.

## Regression coverage and verification

`apps/web/scripts/tender-opening-configuration-state.test.mjs` covers normalized member ordering and changed/restored values. `tender-opening-localization.test.mjs` covers the form's dirty-state integration. Both are included in `npm run test:foundation` and are deferred to the coordinated Web bulk pass. No tests, lint, typecheck, or build were run for this change.

## Status

Implementation and deferred regression sources are present. W-05/T-05 remain open pending the full Web verification and bilingual browser walkthrough.
