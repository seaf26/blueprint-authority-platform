# E-07 — scoped quality/SLA records checkpoint report

**Task / revision:** E-07 — Scoped quality/SLA dashboard; `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.

## Acceptance mapping

| Accepted requirement | Checkpoint disposition |
| --- | --- |
| Counts/history link to exact IR/NCR records | Existing scoped breach history retains the immutable breach and exact inspection references; this checkpoint preserves those projections. |
| Consultant response timeliness stays separate from Contractor quality | Existing projection keeps breach-clock fields separate from the optional later grade outcome. This checkpoint does not derive quality, payment, penalty, or NCR state. |
| An authoritative scoped history read is auditable and fail-closed | Implemented: the server-only decoder now requires the documented response correlation ID in addition to its existing page, timestamp, exact-reference, and grade validation. |

## Concrete gap and exact change

The existing Consultant SLA breach-history BFF decoder accepted an invalid or missing `meta.correlation_id`, although the current Site OpenAPI contract requires a UUID correlation ID for this scoped, immutable history read.

- `apps/web/src/server/auth/dashboard-data.mjs`: validates the documented correlation UUID before returning the breach-history projection as ready; invalid metadata keeps the existing unavailable state.
- `apps/web/scripts/site-consultant-sla-history.test.mjs`: extends the synthetic history regression to reject a malformed audit correlation ID.
- No API/OpenAPI/schema/fixture/route inventory change was needed because the existing contract already requires this field. No tenant/project/role access, record reference, immutable version, grade, NCR, RFI, meeting, progress, evidence, notification, payment, certification, or transfer behavior changed.

## Changed paths

- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/scripts/site-consultant-sla-history.test.mjs`
- `docs/superpowers/plans/2026-11-08-e07-site-records-report.md`

## Tests and checks

Added/extended but **not run**:

- Synthetic Consultant SLA breach-history source regression in `apps/web/scripts/site-consultant-sla-history.test.mjs`.

Executed hygiene only:

- `node --check apps/web/src/server/auth/dashboard-data.mjs`
- `node --check apps/web/scripts/site-consultant-sla-history.test.mjs`
- scoped `git diff --check`

All three checks passed. No tests, database commands, seeds, migrations, lint, typecheck, build, browser walkthrough, contract validation, or external action was run in this checkpoint.

## Remaining decision gates

- E-07 remains unverified and incomplete. Dashboard-wide quality count definitions, retention policy, and recipient/authority policy for broader reporting are not selected here.
- The deferred bulk pass still needs Site API tenant/contract/owner-role denial checks, immutable IR/NCR reference checks, the Web history regression, lint/typecheck/build/contract validation, and authenticated English/Arabic synthetic walkthroughs.
- Penalty terms, payment eligibility/certification/transfers, external notices, and dispute/release decisions remain outside this slice and unavailable.
