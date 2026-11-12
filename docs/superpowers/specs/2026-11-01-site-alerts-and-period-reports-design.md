# Site alerts and daily/weekly reports

The Site module needs a project-scoped, localized alert summary for assignment, return, approval, and overdue states, plus a printable daily or weekly summary of progress, issues, inspections, and actions. Email remains paused.

The implementation uses a durable Site notification inbox written alongside workflow transitions, with recipients resolved from current assignments or active scoped grants. Each notification links into the existing workflow, deduplicates source events, and records its read timestamp. Reads re-check the current project/contract permission and appointment before returning or acknowledging an item. A scheduled overdue scan records meeting actions, submitted inspections, and manual NCRs after their deadlines. The browser polls every 30 seconds while the command center is open. The report combines authorized daily-report content and current Site queues for one contract and an explicit date range. Supporting evidence uses existing protected download routes. Printing uses a multipage print root, leaving invoice print rules intact.

Non-goals: email or external push delivery, changing workflow authority, and cross-contract reporting.

Approach: persist notification records at workflow transitions, resolve recipients through the assigned account or current grant, then enforce current scoped access again when listing or marking read. Overdue scans use stable source keys so repeated scheduler runs do not create duplicate alerts. Browser-only mock alerts are rejected.

Local development runner: from `apps/api`, run `composer run dev:scheduler` in a dedicated terminal alongside the API. It runs Laravel's scheduler loop, which scans overdue Site deadlines and relays the transactional outbox once per minute. A deployment platform must separately invoke `php artisan schedule:run` every minute; this repository does not claim that any production scheduler is configured or active.
