# Site alerts and period reports

## Intent

Give project participants a localized Site alert summary for assigned, returned, approved, and overdue work, and let authorized participants produce a daily or weekly printable snapshot of progress, issues, inspections, and actions.

## Goals

- Show alerts only from workflows and records the signed-in participant can currently access in the selected project contract.
- Link each alert and report item to its existing workflow or protected evidence route.
- Keep all alert and report data contract-scoped and use existing server sessions and authorization checks.
- Provide daily and weekly date ranges, English and Arabic copy, RTL layout, and multi-page printing.
- Keep email delivery disabled.

## Non-goals

- Email, SMS, push notifications, or a new notification-delivery provider.
- Changing workflow decisions or creating new authority grants.
- Public links, data exports to third parties, or unscoped cross-project reporting.

## Design calls

- Alerts are a read-only, current-state projection over existing Site queues. Existing scoped endpoints determine which role sees each alert; the client does not infer recipient authority or create alert records.
- The first alert categories cover assignment, return for action, approval, and overdue status, linking to the current record workflow.
- Reports are rendered from the authorized Site queues and issued daily-report records for one contract and a bounded date window. Daily-report content is read through its existing scoped detail endpoint. Supporting evidence uses existing protected download routes where available; report links otherwise lead to the protected workflow record.
- Printing uses a dedicated multipage print root and does not alter the existing single-page invoice print behavior.

## Approaches considered

- Durable notification table with per-user read state and producer hooks: provides unread history but would require recipient-resolution and transaction changes across Site workflows.
- Current authorized queue projection (selected): follows the existing role-scoped inboxes and avoids duplicating permissions or writing a second workflow ledger.
- Browser-only mock notifications: rejected because it would not reflect the current project records or role access.

## Constraints

- Never expose a record or file merely because its ID appears in a client URL.
- Any unreadable or unavailable source is shown as partial; it must not be interpreted as an empty queue.
- Date filtering uses explicit project-local calendar dates and includes both range endpoints.
- The page is read-only; generating or printing a report must not mutate Site records.
