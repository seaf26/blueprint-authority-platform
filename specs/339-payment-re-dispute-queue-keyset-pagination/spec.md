# Resident Engineer IPC dispute queue keyset pagination

## Requirement

The F-08 Resident Engineer queue must expose every currently eligible unresolved Owner dispute for the current Contract. A fixed result cap must not silently hide additional work. Pagination must preserve the exact source-version, Contract, appointment, and actor-separation filters on every request.

## Acceptance criteria

- Each API response contains at most 100 disputes and a `nextCursor` string or `null`.
- Results use a stable ascending `(disputed_at, id)` keyset. The continuation cursor refers to the final returned row and does not use offset pagination.
- Cursor values are opaque, authenticated/encrypted by the application, bounded in length, and rejected as an invalid request when malformed or tampered with.
- Every page rechecks the current Contract, handover, grant, appointment, identity, exact IPC/QS/RE versions, unresolved state, and existing actor exclusions.
- No page exposes monetary values or changes dispute/payment behavior.
- The BFF accepts only the exact page envelope, validates item count and cursor shape, and forwards the cursor through the authenticated API request.
- The English and Arabic RE queue can append the next page, prevents duplicate dispute IDs, disables concurrent page loads, and exposes a retryable localized error without discarding existing records.
- Refreshing after a stale-version conflict reloads every page the user has already reached; a successful response removes only the resolved row and preserves the other loaded rows and their unsaved response drafts.
- Empty, denied, unavailable, and initial-loading states keep their existing behavior.

## Owned implementation and evidence

- API repository keyset query, service cursor codec/page projection, and controller query validation.
- OpenAPI response/parameter shape and existing isolated-MySQL lifecycle test assertions.
- Session-bound BFF decoder, same-origin route, Web queue pagination, and English/Arabic copy.
- Deferred source regression in `apps/web/scripts/payment-owner-dispute.test.mjs`.

## Deferred bulk verification

Do not run checks during the current coding wave. Include this slice in the serial isolated-MySQL API suite, Payments OpenAPI/route validation, web source regressions, lint/typecheck/build, and authenticated bilingual RE queue walkthrough. Cover 0, 1, 100, 101, and multiple-page result sets; equal timestamps with UUID tie-breaks; tampered/oversized cursors; records resolved between pages; grant/appointment revocation; rival company/actor exclusion; retries; and no financial fields.

F-08 remains open until the full lifecycle, runtime checks, independent review, and Owner acceptance pass.
