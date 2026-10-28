# SITE-MEETING-ACTION-CONCURRENCY-01

- **Goal:** prove two independent MySQL workers racing to complete one assigned Site meeting action produce one committed completion and no duplicate audit/outbox effects.
- **Owned files:** `apps/api/tests/Feature/Site/MeetingMinutesWorkflowTest.php` and this task's verification records.
- **Required contract:** `specs/076-site-meeting-minutes/` and the existing `site.meeting.action.complete` command contract.
- **Boundary:** no workflow, schema, permission, evidence, or UI change; current completion rules remain authoritative.
- **Checks:** focused real-MySQL feature test, targeted Pint, PHPStan production scope if needed, and `git diff --check`.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; preserve the dirty worktree.
- **Status:** local verification only; end review remains pending; do not mark BA-E13/E-05 Done.
