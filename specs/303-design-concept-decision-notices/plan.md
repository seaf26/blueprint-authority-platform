# Implementation plan — Design concept decision notices

1. Return the exact workflow transition event ID from the Design concept repository without changing existing transition payloads.
2. Persist a recipient notice for the immutable submitter account inside the exact decision transaction.
3. Add a Design-owned resolver that rechecks active account/company, exact submission and decision version/FileVersion, and current Architectural Design read authority.
4. Expand the strict project-notification code/target allowlist, BFF open target validation, OpenAPI enum/pattern, and EN/AR labels.
5. Render project notices on both the Design overview and transmittal review screens, retaining the shared explicit read controls.
6. Add synthetic API and Web regression sources for approval, safe target projection, and suppression after current authority loss. Do not execute checks until the coordinated bulk pass.

## Later acceptance evidence

- API/MySQL checks prove exactly one notice per committed decision and no extra notice on command replay; both `approved` and `revise` map to their fixed code.
- Current submitter sees the exact anchor; other accounts, stale versions, mismatched FileVersions, lost appointment, or revoked project grant cannot list/open it.
- Authenticated EN/AR browser walkthrough proves message copy, RTL flow, safe redirect, and read controls.
- OpenAPI, route inventory, Web type parser, lint/typecheck/build, and full notification lifecycle checks pass before any task evidence or Notion status changes.
