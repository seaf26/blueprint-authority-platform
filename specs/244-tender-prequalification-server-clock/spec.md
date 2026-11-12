# T-02/W-05 — server-anchored resubmission deadline display

## Gap

The Contractor prequalification screen compared the published resubmission deadline to the browser's `Date.now()`. Device clock drift could hide a still-open attempt or display upload controls after the server deadline.

## Implementation

The authenticated API read includes an ISO server-time anchor. The strict Web adapter requires and preserves it. The workspace advances that anchor using `performance.now()` elapsed time and compares it with the exact configured resubmission deadline. The displayed window closes at the same boundary as the API command (`now >= deadline`). This is presentation guidance only: the transactional submit command still rechecks the server deadline, current rule, and preceding Fail decision.

The OpenAPI projection documents the server time as non-authoritative for authorization. No deadline, attempt rule, evidence, or API mutation semantics changed.

## Regression sources

- `apps/api/tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` asserts the read projection supplies a parseable server time.
- `apps/web/scripts/dashboard-data.test.mjs` asserts the strict adapter retains the anchor.
- `apps/web/scripts/tender-prequalification-resubmission.test.mjs` protects monotonic elapsed-time use, the absence of browser wall-clock use, and API/OpenAPI/parser alignment.

## Verification status

Regression sources are added but have not been run. No API tests, Web tests, OpenAPI validation, lint, typecheck, build, or browser walkthrough was run for this checkpoint. T-02/W-05 remain open pending coordinated bulk verification and Owner review.
