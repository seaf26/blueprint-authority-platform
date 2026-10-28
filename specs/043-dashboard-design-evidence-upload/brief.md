# Task 043 — Upload and attach Design revision evidence from the dashboard

**Status:** implemented and locally verified; owner review pending.

## Brief

- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` plus preserved uncommitted local work.
- **Owned files:** Design revision dashboard composition; Next.js same-origin evidence submission route; typed BFF upload/attach flow and tests; task brief and verification.
- **Authority:** accepted PL-05 exact-version evidence contract; Task 042 upload API; existing `attach-evidence` API contract; `apps/web/AGENTS.md` dashboard shell and server-side token rules.
- **Acceptance:** an authenticated dashboard user can select a file for an awaiting-evidence revision, submit through a CSRF-checked same-origin BFF route, and request upload then exact-version attachment using separate stable command IDs. Browser code never receives access/refresh tokens. API remains authoritative for grant, appointment, assignment, and reservation checks. The screen shows success only after attachment succeeds, retains a retryable safe result if upload succeeded but attach did not, and handles inaccessible/session/server errors without claiming workflow completion.
- **Checks:** focused BFF workflow tests for upload/attach ordering, stable retry IDs, malformed/private API responses, API denial and partial failure; web lint/type/build; API suite and contract validation; `git diff --check`.

## Boundaries

Do not add private file viewing or download, signed URLs, Autodesk integration, provider activation, file size/format policies, or a second theme/UI system. Do not store evidence bytes or bearer tokens in browser storage. Upload and attach remain separate API commands even when the dashboard offers them as one guided operation.
