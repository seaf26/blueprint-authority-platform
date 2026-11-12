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

- Workflow transition notifications are written in the same database transaction as the assignment or decision, are deduplicated by source event and recipient (independent of presentation category or target path), and retain a per-recipient read timestamp.
- A scheduled overdue scan materializes notifications for overdue open meeting actions, submitted inspection requests with elapsed due dates, and open manual NCRs. Stable source keys prevent duplicates.
- The inbox is contract-scoped, rechecks the user's current grant and any required execution appointment on every read, returns at most 50 latest notifications, and acknowledges individual or all currently authorized notifications through CSRF-protected commands. Users can filter by category and persist their own muted categories for a contract.
- The browser receives the authorized inbox through an authenticated BFF SSE stream with `private, no-store, no-transform` caching at both API and browser-proxy boundaries. The API rechecks scope on each one-second stream tick, emits access revocation before ending, and bounds each stream to 25 seconds so native EventSource reconnection refreshes credentials and cleans up abandoned connections. The UI describes these as live updates. No WebSocket, broker, or paid provider is added.
- JSON inbox responses and SSE snapshots share one strict browser/BFF parser for notification IDs, categories, titles, system codes, allowed internal targets, timestamps, and user preferences. Invalid streamed events are discarded without replacing the current inbox.
- In addition to assignment, return, approval, and overdue scans, answering an RFI, completing a meeting action, and responding to a manual NCR create recipient-scoped notification records within their existing workflow transaction.
- Meeting-action assignment and completion notices retain the exact action UUID and business version. An assignment remains visible only to the assigned account while the action is open; a completion notice remains visible only to the minutes issuer after completion. Both are checked against the current project, Contract version, and immutable minutes record before inbox projection.
- Deadline notices now pin the source inspection, meeting action, or manual-NCR deadline version. Inbox reads re-evaluate the effective due time and current assignee/owner against the current project and Contract; a later inspection transition, meeting-action completion, or NCR deadline revision suppresses an obsolete notice. Verified outage-adjusted inspection deadlines use the same continuous-hour calculation as the scanner.
- The first alert categories cover assignment, return for action, approval, and overdue status, linking to the current record workflow.
- Reports are rendered from the authorized Site queues and issued daily-report records for one contract and a bounded date window. Daily-report content, in-range inspection evidence references, issued meeting-action completion evidence, and report-period RFI attachment references are read through their existing scoped detail endpoints. Supporting evidence uses existing protected preview/download routes where available; unreadable detail is shown as partial, and report links otherwise lead to the protected workflow record.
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

## Implementation checkpoint — 2026-11-11

The printable period report now lists contract-scoped manual NCRs issued within the selected date range under Issues and delays, including the existing severity, discipline, location, corrective action, status, issue/deadline times, and exact Site workflow link. It previews only the exact NCR/response/decision FileVersions already authorized by the NCR queue. The links use the current same-origin private evidence route; no new API access or broader data projection was added. Regression sources cover date filtering, exact evidence linkage, and the bilingual NCR section. Execution remains deferred to the coordinated bulk verification and browser walkthrough.

## Consultant drawing preview checkpoint — 2026-11-11

The Consultant review queue now exposes the exact submitted drawing FileVersion and submission timestamp only for a current queued drawing with valid awarded-Contractor owner scope. A scoped private stream rechecks current appointment/grant, queue membership, Contract handover, exact file ownership/version, and checksum-backed storage before sending bytes; it records start/completed delivery audits. The review queue and period report use the shared bounded Site evidence preview. Route inventory, OpenAPI, parser, and regression sources were updated. See [spec 229](../229-site-consultant-shop-drawing-preview/spec.md). All checks and browser review remain deferred; this source change is unverified.

## Inspection evidence preview checkpoint — 2026-11-11

The printable period report now loads each in-range inspection's existing scoped detail projection, validates the returned inspection ID and unique FileVersion IDs, and presents those exact files in the shared bounded inline preview. Preview requests use the existing private inspection-evidence stream, which rechecks current Site authorization and exact inspection evidence ownership. If an inspection detail cannot be read or fails validation, the report marks the source partial instead of treating missing evidence as an empty result. No API permission or file route was added. Regression sources cover exact IDs, scoped preview wiring, and partial failure. Checks and browser walkthrough remain deferred.

## Meeting action completion evidence preview checkpoint — 2026-11-11

The report now loads each issued minutes record's scoped detail and validates the exact minutes ID/version, Contract scope, action references, action state, and unique completion FileVersion IDs. Open actions remain visible from the history summary when details fail, with the report marked partial. Completed actions are included by due date, completion date, or meeting date, and their exact completion files use the existing private action-evidence stream. No API permission or file route was added. EN/AR state labels and regression sources were updated; checks and browser walkthrough remain deferred.

## RFI attachment preview checkpoint — 2026-11-11

The report now resolves in-period RFI rows through the existing exact Project/Contract-scoped RFI detail endpoint and accepts only matching RFI ID/version/scope with unique question/answer FileVersion references. Previews use the existing private RFI attachment route, which rechecks the current RFI read scope and exact attachment ownership. The same-origin BFF detail route is private/no-store. Invalid or inaccessible detail keeps the RFI row and marks the report partial. EN/AR attachment labels and parser/report regression sources were added. Checks and browser review remain deferred.
