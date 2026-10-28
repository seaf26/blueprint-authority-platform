# Task 102 — Persist immutable shared audit events

- **Status:** implementation in progress; runtime adoption and owner review remain open.
- **Task:** add the MySQL persistence primitive for the reviewed candidate event shape from Task 101.
- **Current revision:** `b95d90238c715b573134b3be82a16ebefea5ec34` on `feature/shared-audit-persistence`.
- **Owned files:** `apps/api/app/Modules/Foundation` audit event DTO/service/repository/model, one migration, focused MySQL feature tests, this brief.
- **Authority:** Task 101 contract `audit-event/v1`; PL-06 requires committed actor, role, organisation, IP, server time, exact scope, record versions and decision evidence. Foundation owns cross-module append infrastructure; it will not mutate any other module's tables.
- **Checks:** focused MySQL tests proving append, exact shape/version, update denial, delete denial (including direct SQL), rollback behavior, Pint, PHPStan, and `git diff --check`.
- **Next dependency:** connect Identity grant issue/revocation in the same transaction using authoritative actor role and request IP; later signature invalidation and scoped Auditor export remain separate work.

This task only persists accepted event envelopes. It does not choose legal signature validity, retention duration, an Auditor export permission or route, or a universal policy for event production.
