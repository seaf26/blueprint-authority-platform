# Account settings page

- **Task:** ACC-01 — provide account details, preferences, password update, and sign-out.
- **Baseline:** `e8849a5` on `feature/site-acceptance-gaps`.
- **Owned files:** account settings route and components, locale dictionaries, sidebar navigation, IdentityAccess password controller/service, API route inventory/OpenAPI, and the existing BFF auth boundary.
- **Contract decision:** account owner requested self-service password change. Require the current password, a confirmed new password of at least 12 characters, and revoke all issued sessions after success. The actor is always derived from the current authenticated session; no account/user selector is accepted.
- **Checks:** relevant web lint, typecheck and production build; PHP formatting/static analysis and API/contract checks where the already-running suite permits. Do not change accepted evidence pins as part of this task.
- **Dependency:** user signs in again with the new password after the update; no password-reset email flow is included.

## Checkpoint — 2026-11-04

- `'/Users/seafgamel/Library/Application Support/Herd/config/nvm/versions/node/v22.23.4/bin/node' '/Users/seafgamel/Library/Application Support/Herd/config/nvm/versions/node/v22.23.4/lib/node_modules/npm/bin/npm-cli.js' ci --ignore-scripts` — passed; installed 317 packages from the lockfile and reported 0 vulnerabilities.
- `npm run lint` — exit 0 across 513 files; reports 6 warnings and 608 informational Tailwind class-order notices in the existing web tree.
- `npx biome check` on the five changed TypeScript files — exit 0; 11 informational Tailwind class-order notices, no errors.
- `'/Users/seafgamel/Library/Application Support/Herd/config/nvm/versions/node/v22.23.4/bin/node' node_modules/next/dist/bin/next typegen` — passed.
- `'/Users/seafgamel/Library/Application Support/Herd/config/nvm/versions/node/v22.23.4/bin/node' node_modules/typescript/bin/tsc --noEmit` — passed.
- `'/Users/seafgamel/Library/Application Support/Herd/config/nvm/versions/node/v22.23.4/bin/node' node_modules/next/dist/bin/next build` — passed; build output includes `/dashboard/account`.
- `impeccable detect --json` on the account page, logout control, navigation, locale dictionary, and layout control — returned `[]`.
- `git diff --check` — passed. No tests or authenticated browser walkthrough were run in this checkpoint.
- **Scope update:** owner requested that the account page support password changes; implement a verified current-password flow and invalidate all sessions on success, then require a fresh sign-in.

## Final implementation verification — 2026-11-04

- Focused password API tests — 3 passed, 18 assertions. Full MySQL API suite — 578 passed, 4,875 assertions. Route inventory — 4 passed, 61 assertions. PHPStan and Pint checks for the new password flow passed.
- Focused Site meeting-minutes and phase integration contract checks — 13 passed. The full contracts suite — 449 passed and 2 failed; both failures are the unchanged accepted PL-01 pins for EV-SITE/BA-E06 #1, EV-SITE/BA-E06 #3, and EV-SITE/BA-E07 #1. Those pins were preserved.
- Web production build — passed in an isolated copy using Node.js 22.23.4; output includes `/dashboard/account` and `/api/auth/password`. The build includes TypeScript validation. Biome check of all 12 changed web files and `git diff --check` passed; Biome reports one non-blocking nested-ternary warning and nine Tailwind class-order suggestions.
- The local browser was signed out: `/dashboard/account` redirected to `/auth/v2/login` (307), so authenticated visual walkthrough remains pending sign-in.
- No commit, push, or deployment was performed.

## Sidebar discoverability follow-up — 2026-11-04

- The account page and its password, sign-out, language, and appearance controls already existed. The sidebar footer profile link now visibly says **Account settings**, includes a settings icon, and highlights while `/dashboard/account` is active. Text comes from the existing English/Arabic locale dictionaries; the RTL sidebar placement is unchanged.
- Node 22 `tsc --noEmit`, Biome on `nav-user.tsx`, `git diff --check`, and `impeccable detect --json` on the account page and sidebar user link passed.
- `/dashboard/account` returns the expected sign-in redirect while the local browser is signed out; authenticated visual verification remains pending.
- An isolated production build compiled the application but could not finish writing build diagnostics because the machine ran out of disk space (`ENOSPC`). The temporary build copy was removed. No retry was attempted while less than 1 GiB remained free.
