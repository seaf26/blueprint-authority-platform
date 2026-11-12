# Site command center server-clock deadline display

## Goal

Keep the Site command center's overdue-inspection label aligned with the API's clock. The dashboard currently derives overdue status from the browser wall clock, which can be wrong when the workstation clock drifts.

## Source and scope

- The Site inspection queue API envelope already provides `meta.data_as_of` from the API server.
- Preserve this timestamp through the authenticated dashboard-data adapter and same-origin BFF route.
- Capture a monotonic timestamp when the API response is received, then advance the server timestamp with `performance.now()` so time spent loading other dashboard queues is included and the UI can update during an open session without consulting the user's wall clock.
- If the queue does not return a valid server-time anchor, show no client-derived overdue classification. The existing API remains authoritative for all commands and workflow state.
- This changes only Site command-center display timing. It does not change SLA configuration, deadlines, grace, outage adjustments, escalation, or notification behavior.

## Acceptance criteria

1. The strict queue adapter requires and preserves a valid UTC `meta.data_as_of` timestamp.
2. The command-center BFF response carries that exact API timestamp without exposing credentials.
3. Overdue inspection display uses the server-time anchor advanced by a monotonic browser clock; no browser wall-clock fallback is used when the anchor is absent or invalid, including when a caller omits the optional clock argument.
4. The derived view refreshes periodically while mounted so an inspection can transition to overdue without a new data fetch.
5. EN/AR copy, deadline values, permissions, API workflow state, and Site source data are unchanged.
6. Deferred regression sources cover valid/missing timestamp parsing, no-anchor behavior, and monotonic-clock use. Runtime checks and browser verification remain part of the coordinated bulk pass.

## Changed sources

- `apps/web/src/server/auth/dashboard-data.mjs` and `.d.mts`
- `apps/web/src/app/(main)/dashboard/site/site-command-center.tsx`
- `apps/web/src/app/(main)/dashboard/site/site-command-center-model.mjs`
- `apps/web/scripts/dashboard-data.test.mjs`
- `apps/web/scripts/site-command-center.test.mjs`

## Verification status

Regression sources were added but not executed, per the code-first bulk-verification instruction. The Site command center acceptance remains open until the coordinated web suite and authenticated EN/AR browser walkthrough pass, followed by independent review.
