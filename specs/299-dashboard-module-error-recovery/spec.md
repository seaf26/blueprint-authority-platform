# Active dashboard module error recovery

## Scope

Provide safe recovery from unexpected render or data errors in active Projects, Site, and Tender route groups. Reuse the dashboard shell's semantic Card/Button styles. Legacy/demo dashboards remain out of scope.

## Acceptance

1. An error in an active Projects, Site, or Tender page shows a shared localized fallback with a retry action.
2. The fallback reads the account locale without rendering error details, and presents Arabic with `lang="ar"` and RTL direction.
3. The error boundary does not expose server messages, digests, project or Tender identifiers, or private file/financial data.
4. Existing nested error boundaries remain authoritative for their more specific routes.
5. No workflow, API, authorization, or persisted state changes.

## Regression and verification

- `apps/web/scripts/dashboard-module-error.test.mjs` covers route-group wiring, bilingual direction, the Next error boundary's `reset` callback wired to the retry button, and non-disclosure of error details.
- Run the source regression, web lint/typecheck/build, and authenticated EN/AR error-recovery walkthrough during the coordinated Web bulk pass.

## State

Implementation and deferred regression now use and assert the Next error boundary's `reset` callback for retry. No tests, lint, typecheck, build, or browser walkthrough have run. W-01–W-05 remain open until the full module and error-state walkthrough passes.
