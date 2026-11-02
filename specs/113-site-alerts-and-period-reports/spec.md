# Site alerts and period reports

## Intent

Give project participants a localized Site alert summary for assigned, returned, approved, and overdue work, and let authorized participants produce a daily or weekly printable snapshot of progress, issues, inspections, and actions.

## Goals

- Persist assignment, return, approval, and overdue notifications for their intended recipients, then re-check current contract and Site authority before displaying or acknowledging them.
- Link each alert and report item to its existing workflow or protected evidence route.
- Keep all alert and report data contract-scoped and use existing server sessions and authorization checks.
- Provide daily and weekly date ranges, English and Arabic copy, RTL layout, and multi-page printing.
- Keep email delivery disabled.

## Non-goals

- Email, SMS, push notifications, or a new notification-delivery provider.
- Changing workflow decisions or creating new authority grants.
- Public links, data exports to third parties, or unscoped cross-project reporting.

## Design calls

- Workflow transition notifications are written in the same database transaction as the assignment or decision, are deduplicated by source event and recipient, and retain a per-recipient read timestamp.
- A scheduled overdue scan materializes notifications for overdue open meeting actions, submitted inspection requests with elapsed due dates, and open manual NCRs. Stable source keys prevent duplicates.
- The inbox is contract-scoped, rechecks the user's current grant and any required execution appointment on every read, returns at most 50 latest notifications, and acknowledges individual or all currently authorized notifications through CSRF-protected commands. Users can filter by category and persist their own muted categories for a contract.
- The browser receives the authorized inbox through an authenticated BFF SSE stream. The API rechecks scope on each one-second stream tick, emits access revocation before ending, and bounds each stream to 25 seconds so native EventSource reconnection refreshes credentials and cleans up abandoned connections. No WebSocket, broker, or paid provider is added.
- In addition to assignment, return, approval, and overdue scans, answering an RFI, completing a meeting action, and responding to a manual NCR create recipient-scoped notification records within their existing workflow transaction.
- The first alert categories cover assignment, return for action, approval, and overdue status, linking to the current record workflow.
- Reports are rendered from the authorized Site queues and issued daily-report records for one contract and a bounded date window. Daily-report content is read through its existing scoped detail endpoint. Supporting evidence uses existing protected download routes where available; report links otherwise lead to the protected workflow record.
- Printing uses a dedicated multipage print root and does not alter the existing single-page invoice print behavior.

## Approaches considered

- Durable notification table with per-user read state and producer hooks (selected): supports unread history and assignment/decision alerts while rechecking current authority at delivery time.
- Current authorized queue projection: simpler to ship but cannot preserve read state or reliably notify the exact recipient of a transition.
- Browser-only mock notifications: rejected because it would not reflect the current project records or role access.

## Constraints

- Never expose a record or file merely because its ID appears in a client URL.
- Any unreadable or unavailable source is shown as partial; it must not be interpreted as an empty queue.
- Date filtering uses explicit project-local calendar dates and includes both range endpoints.
- The page is read-only; generating or printing a report must not mutate Site records.
- Email and external push delivery remain disabled. Background overdue processing depends on the Laravel scheduler running.
