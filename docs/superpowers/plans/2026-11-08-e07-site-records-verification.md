# E-07 Consultant SLA history decoder — independent verification

**Task / revision:** E-07; `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.

## Review result

No defect found in the reviewed E-07 slice.

- `loadConsultantSiteSlaBreaches` validates the returned page and exact-reference fields and now rejects a `meta.correlation_id` that does not match the UUID pattern. A missing value becomes `""` through the nullish fallback and is rejected by the same check, so neither malformed nor missing correlation metadata can return `status: "ready"`.
- The focused synthetic regression exercises a valid response and confirms its breach reference, inspection reference, later grade, responsible account, and pagination state are retained. It then changes only the correlation ID to an invalid value and expects `status: "unavailable"`; this distinguishes the audit-metadata failure from item parsing.
- The BFF request continues to use the caller-supplied exact `contractId` in the contract-scoped breach-history endpoint. The history presentation links through the returned exact inspection record ID. The visible fields keep breach timestamps separate from the optional later grade outcome, so SLA timeliness is not rendered as Contractor quality.
- The reviewed decoder hunk only adds response validation. No payment, penalty, notification, or dispute behavior was changed in this slice.

The contract-scoped BFF path and client presentation were inspected as context; this verification does not independently re-run or re-certify server-side Owner/Contract authorization, which is outside the reviewed changed-path slice.

## Changed paths reviewed

- `apps/web/src/server/auth/dashboard-data.mjs` — E-07 Consultant SLA breach decoder hunk.
- `apps/web/scripts/site-consultant-sla-history.test.mjs` — E-07 malformed correlation regression hunk.
- `docs/superpowers/plans/2026-11-08-e07-site-records-report.md` — checkpoint scope and claims.

## Checks

- `node --check apps/web/src/server/auth/dashboard-data.mjs` — passed.
- `node --check apps/web/scripts/site-consultant-sla-history.test.mjs` — passed.
- `git diff --check -- apps/web/src/server/auth/dashboard-data.mjs apps/web/scripts/site-consultant-sla-history.test.mjs` — passed.
- Tests, build, database commands, and browser verification were not run, as instructed.

E-07 remains incomplete and is not claimed complete by this verification.
