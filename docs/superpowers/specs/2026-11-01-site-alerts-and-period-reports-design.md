# Site alerts and daily/weekly reports

The Site module needs a project-scoped, localized alert summary for assignment, return, approval, and overdue states, plus a printable daily or weekly summary of progress, issues, inspections, and actions. Email remains paused.

The implementation will use the existing session-protected Site queues as the source of truth. Alert visibility follows the role-scoped queues; each item links into the existing workflow. The report will combine authorized daily-report content and current Site queues for one contract and an explicit date range. Supporting evidence will use existing protected download routes; any item without a direct evidence route will link to its protected workflow detail. Printing will use a multipage print root, leaving the invoice print rules intact.

Non-goals: persistent notification history/read receipts, external delivery, changing workflow authority, and cross-contract reporting.

Approach considered: a durable notification table and transition hooks would support unread history but requires broader recipient resolution across workflows. A read-only authorized queue projection is selected for this implementation because it follows current role access without duplicating authorization state. Browser-only mock alerts are rejected.
