# E-04 Site NCR response and closure checkpoint

- **Task:** Blueprint Authority E-04 / BA-E09 and BA-E10, implementation checkpoint.
- **Branch and starting revision:** `feature/blueprint-completion` at `5470a1d` (`5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`). Changes below are uncommitted.
- **Approved plan:** `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`, Wave 4 and global constraints.
- **Current criteria:** Live E-04 record (read 2026-11-08) says deadline, severity, evidence, separate response and reasoned closure, with no payable effect from closure. BA-E10 AC1–AC4 additionally specify on-time/late response, required action/actor/time/evidence/linked IR facts, no payment from response acceptance, and a separate closure decision after eligible Grade A follow-up inspection.
- **Relevant Site specs:** `specs/008-site-contracts/spec.md`, `specs/008-site-contracts/verification.md`, and `specs/122-site-independent-ncr-lifecycle-review/spec.md`.

## Scope and paths

- **Owned edits:**
  - `apps/api/app/Modules/Site/Http/Controllers/ReviewManualSiteNcrController.php`
  - `apps/api/app/Modules/Site/Services/ReviewManualSiteNcr.php`
  - `apps/api/app/Modules/Site/Http/Controllers/ReviewGradeDSiteNcrController.php`
  - `apps/api/app/Modules/Site/Services/ReviewGradeDSiteNcr.php`
  - `apps/api/tests/Feature/Site/SiteRfiTest.php`
  - `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`
- **Checkpoint:** `docs/superpowers/plans/2026-11-08-site-ncr-response-closure-report.md`.
- No repository, database, cross-module, web, OpenAPI, or payment files were changed. Existing dirty work and `tmp/` were preserved.

## Findings

- `RespondToManualSiteNcr` verifies the currently authorized Contractor company and scoped grant, exact open NCR/version, required response fields at the HTTP boundary, and response evidence pinned to its exact FileVersion owner and Contract/project/company scope. It records submission time and `late` against the NCR's configured deadline; late responses remain append-only and do not close the NCR.
- `ReviewManualSiteNcr` requires an appointed, scoped Consultant Engineer, the latest exact response version, a non-empty reason, and closure evidence. Further instructions leave the NCR open. Closure is a separate immutable decision and publishes `acceptedQuantityRef: null`.
- **Concrete gap fixed:** both manual and Grade D Consultant review controllers used `min:1` for `reason`, which accepts whitespace-only text; their service guards also did not reject it. Both boundaries now reject a reason without non-whitespace characters. Regression sources assert a whitespace-only closure request is rejected before a decision is written, then allow the existing valid reasoned closure path.
- The existing lifecycle regression already checks exact FileVersion ownership, response separation, a late response, reasoned closure, exact Owner read scope, and an empty Site accepted-quantity payment source after closure.
- The Site contract says severity is recorded as entered and no central severity scale is configured. The critical-NCR alert threshold and Penalty Engine rules remain unresolved; no threshold, notification, penalty, payment, or eligibility rule was added or inferred.
- **Code vs coverage:** the whitespace-only reason gap required a narrow Site behavior fix in both closure paths. Additional regression coverage rejects blank corrective-action text and missing response evidence without a response row, freezes the manual response exactly at its configured deadline and asserts it is classified on time, and verifies the reason guard for manual and Grade D closure. Existing late-response coverage remains. Severity remains a recorded free-form label; no scale, critical threshold, Penalty Engine or payment rule was inferred. Grade D NCRs still receive no invented deadline.

## Checks and tests

- PHP syntax checks passed for both updated controllers, both updated services, and both touched feature test files.
- Path-scoped whitespace checks emitted no diagnostics for the tracked test edits or the new report.
- The focused MySQL API test and all other tests were **added/retained but not run**, as requested; execution is deferred to bulk verification.
- No lint, static analysis, contract validation, browser walkthrough, build, or full diff check was run in this checkpoint.

## Remaining gates

- E-04 remains **Review**, not complete. E-03 and PL-06 dependencies, bulk verification, and Owner acceptance remain open.
- BA-E09 critical-threshold configuration and BA-E10 manual-NCR follow-up inspection policy remain unresolved. Grade D redo closure behavior is separate from this manual-NCR coverage-only slice.
- No Notion status was changed; no commit, push, deploy, payment, or external effect occurred.
