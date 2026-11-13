# Project notification read controls

## Task brief

- **Task:** PL-16 continuation — explicit read state for project-scoped notices.
- **Base:** `a246ae9` (`dev`).
- **Owned files:** ProjectNotifications service/controllers/routes, Design phase and aggregate OpenAPI, route inventory, web session BFF/data adapter, same-origin API routes, Design review UI and EN/AR copy, and regression sources.
- **Source contract:** `specs/011-notification-contracts/spec.md`; follow the existing Site notification read command and same-origin CSRF patterns without importing Site permissions or Site tables.
- **Checks:** Add API and web regression sources during coding. Defer tests, lint, PHP analysis, OpenAPI/route validation, build, and browser review to the coordinated bulk pass as directed by the owner and repository instructions.
- **Next dependency:** PL-16 bulk lifecycle verification and independent review. No Site Contract authority, email, provider, or workflow side effect is introduced.

## Acceptance

1. A recipient may mark only their own current, source-resolved project notification as read. Revalidate active account, exact project, current source version, current Design reviewer grant, and assignment inside the write transaction. Repeating the command is safe.
2. Mark-all affects only currently visible, unread rows for the current recipient and project. Recheck current `project.read` authority inside the write transaction before querying or mutating notification rows. Stale or revoked-source rows remain inaccessible and do not gain any visibility from being marked read.
3. Reads are explicit POST commands with same-origin and CSRF checks at the web boundary. GET list/open stay side-effect free.
4. The Design review inbox has localized per-item and mark-all controls, preserves safe internal notification targets, and reports mutation failures without optimistic loss of server state.
5. OpenAPI, route inventory, API regression sources, and Web regression sources describe the same commands.
6. Invalid command bodies return the documented `422`; write regressions cover reassignment, source-version mismatch, revoked authority, wrong recipient, and cross-project access.

## Limits

This slice supports the currently implemented Design reviewer-assignment code only. It does not add notification type preferences, delivery channels, email, providers, or workflow approval actions.
