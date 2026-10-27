# Tender publication dashboard — implementation brief

- **Task:** Connect the accepted Tender publication command to the Next.js dashboard.
- **Starting revision:** `eacc924` on `feature/dashboard-login-action-gates`; preserve existing uncommitted work.
- **Confirmed inputs:** platform-managed active work-field list; all five current Design freezes are required; exact file-version IDs are authoritative; no rubric, passing score, pricing, or legal penalty behavior may be invented.
- **Existing API:** `GET /api/v1/tender-work-fields`; `POST /api/v1/projects/{projectId}/tenders/commands/publish` with current publication contract, scoped authorization, idempotency, exact-version checks, freeze gate and outbox.
- **Web ownership:** dashboard route, typed session-bound BFF read/submit functions, same-origin and CSRF-protected route handler, accessible form and actionable API guard errors. Do not expose Passport credentials or make the browser call the API directly.
- **Behavior:** select a currently active work field from the API; collect Owner-supplied package terms and exact immutable document-version IDs; submit one full-project package with an idempotency key; display the accepted Tender ID or server blockers. Do not report published until the API returns success.
- **Limit:** no controlled-evidence picker endpoint is currently available. The form must label version IDs as exact source IDs and must not imply it has verified a document before the API accepts it. A scoped picker and platform catalog administration remain separate follow-up work.
- **Verification:** test parser and status mapping, malformed/unknown fields, unauthenticated/denied/guard-blocked responses, duplicate submit protection, active-field loading, form validation, then run web lint/type/build and API publication tests.
- **Delivery:** local only. No merge, push, deployment, or external provider activity.
