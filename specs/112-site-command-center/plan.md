# Implementation Plan

1. Add a Site-owned, contract-scoped daily-report list service and GET endpoint using the same access checks as the existing single-report read; add OpenAPI documentation and API regressions.
2. Build an English/Arabic Site command-center component that loads the existing authorized Site queues concurrently, derives the six summary categories, handles partial failures, and links to existing workflow sections/details.
3. Add stable anchors to existing Site workflow sections and place the command center above them on the Site page.
4. Add web tests for categories, partial access/failure, localization/direction, overdue calculation, and navigation. Run focused API/web tests, lint, typecheck, and build.

## Risks and mitigations

- Existing queue endpoints return role-specific projections; preserve those access boundaries and report partial visibility instead of assuming one role can see every section.
- An unbounded report or meeting history could make the dashboard slow; cap visible recent items after retrieving authorized data and avoid fetching unrelated record content.
- Deadlines use ISO timestamps and may be absent; show missing deadlines as not configured and do not count them overdue.
