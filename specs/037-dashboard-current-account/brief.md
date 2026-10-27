# Task 037 — Show the authenticated customer account in the dashboard

- **Work type:** shared API-to-dashboard working feature.
- **Goal:** replace template preview users with the account returned by the existing Identity `GET /api/v1/me` contract and show only implemented Blueprint Authority workspaces in signed-in navigation.
- **Current revision:** local uncommitted `feature/dashboard-login-action-gates` at base `eacc924a9a18b895b1e87480dfb3854ac8e0a690`.
- **Owned files:** `apps/web/src/server/auth/**`, dashboard layout/sidebar/navigation and account presentation, focused BFF data tests, and this task record. Identity API contract/runtime is read-only for this task.
- **Authority:** existing `GET /api/v1/me` contract returns account ID, label, company ID and record version. Credentials stay server-side. The dashboard may display only parsed current-account fields, never sample users as the signed-in person.
- **Failure behavior:** expired/missing session returns to login; unsupported principal is denied; unavailable or malformed `/me` response shows an honest retry state without rendering a template identity.
- **Navigation:** retain the adopted sidebar/theme shell, but expose only Projects until another Blueprint Authority workspace has a connected runtime; the source template's CRM/demo routes are not production features.
- **Out of scope:** profile editing, company switching, billing, role lists, user email/avatar lookup, or logout changes.
- **Checks:** TDD parser/BFF tests, full frontend foundation tests, Biome on changed files, strict TypeScript, production build, and `git diff --check`.
- **Next dependency:** after review, continue the first Design revision/evidence association only after adding a safe reservation/ownership contract for exact FileVersion membership. No file upload or provider is activated here.
