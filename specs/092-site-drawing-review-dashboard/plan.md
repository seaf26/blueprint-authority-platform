# SITE-DRAWING-DASHBOARD-01 plan

1. Add red API and contract tests for a Contractor-scoped negative-review selector, then extend the current options read under the existing submit grant.
2. Add red web behavior tests for three decision values, their typed client payload, exact parent-ref serialization from the selector, and denial/error copy.
3. Extend the server-side typed client and BFF validation to accept only the documented decision enum and optional exact parent ref.
4. Extend the existing review and submission cards using existing controls, preserving retry command IDs and accessible status text.
5. Run focused tests, formatting/lint/type/build checks with Node 22, and record evidence plus the absence of a browser end-to-end run.
