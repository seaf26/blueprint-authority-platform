# Local preview role-login contract

## Goal and boundaries

Keep the temporary development-only role sign-in buttons aligned with every role currently exposed by the server. The browser sends only a role identifier; the server resolves a configured synthetic email and the private local password before calling the same-origin authentication flow. This is a local development convenience, not a project workflow and not a production login feature.

Do not add roles, users, grants, seed commands, credentials, authentication endpoints, or persistent data. Do not weaken host, environment, flag, local-API, password-length, CSRF/session, or identity checks. Do not reveal or copy password values.

## Current implementation and gap

- `apps/web/src/server/auth/preview-login.mjs` exposes 12 configured role IDs (`design-consultant`, `design-document-controller`, `design-owner-reviewer`, `design-owner-ceo`, `design-owner-document-controller`, `owner-finance`, `contractor`, `qualified-contractor`, `committee`, `site-consultant`, `site-quantity-surveyor`, and `site-resident-engineer`) plus `owner` when a valid synthetic Owner email is configured. These roles remain gated by development mode, the explicit local-preview flag, a local host, a local API base, and a sufficiently long configured password.
- Server role-to-email mapping and password resolution stay in the server module. Owner email comes from `LOCAL_PREVIEW_OWNER_EMAIL`; other synthetic email identities are defined there.
- API identities are provisioned only by existing local preview seeders: `LocalSiteAcceptancePreviewSeeder`, `LocalDesignRevisionPreviewSeeder`, and `LocalTenderRegistrationPreviewGrantSeeder`. These require their existing local-only guards and private environment values.
- The login locale dictionaries already contain English and Arabic labels for all seven role IDs.
- Browser button copy and `login-flow.d.mts` currently reuse the shared `PreviewLoginRole` declaration from `preview-login.d.mts`. The regression source checks the declared union against the exact 13-role server set to prevent drift.

## Data and credentials for acceptance

- **Role data:** the seven existing role IDs and email mapping in `apps/web/src/server/auth/preview-login.mjs`; no company/project records are added by this task.
- **Synthetic account sources:** `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php`, `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`, and `apps/api/database/seeders/LocalTenderRegistrationPreviewGrantSeeder.php`. The Owner address is supplied through `LOCAL_PREVIEW_OWNER_EMAIL`.
- **Credential source:** `LOCAL_PREVIEW_LOGIN_PASSWORD` in ignored `apps/web/.env.local`; the matching private API password comes from the relevant existing seeder environment variables, including `SITE_PREVIEW_PASSWORD` or `DESIGN_PREVIEW_PASSWORD`. No password value belongs in repository files, Notion, command output, or regression fixtures.
- **Automated acceptance identity:** source-level regression assertions only; they require no login, database, seeder, or password. The later browser walkthrough requires the already-provisioned synthetic account for each button being reviewed and matching local password configuration.

## Acceptance criteria

1. One shared `PreviewLoginRole` type covers exactly the server's existing 12 fixed role IDs plus the optional configured Owner role, and is reused by server result declarations, browser button props, and login submission declarations.
2. English and Arabic dictionaries contain a nonempty localized label for every exposed role.
3. Every fixed role email matches the corresponding existing local seeder; the optional Owner role remains sourced from `LOCAL_PREVIEW_OWNER_EMAIL` and the existing owner fixture setup.
4. The client sends only the selected role identifier to `/api/auth/preview-login`; it never receives or posts a role email or password.
5. Existing fail-closed environment/host/local-API/password gates and same-origin login behavior remain unchanged.
6. No role, account, permission, grant, persistent data, authentication API, or production behavior changes.
7. Regression sources verify the role/type/locale/seeder mapping and that every browser login action remains a role-only request. Checks and browser walkthrough are deferred until the agreed bulk-verification phase.

## Dependencies and files

- Depends on the existing local-only preview login route, role map, private environment configuration, and seeders listed above.
- Expected changes: `apps/web/src/server/auth/preview-login.d.mts`, `apps/web/src/lib/auth/login-flow.d.mts`, `apps/web/src/app/(main)/auth/_components/preview-login-buttons.tsx`, an existing or new preview-login source regression, and this spec/task checklist.
- No API, seeder, locale text, route, permission, database, or authentication logic change is expected.

## Deferred verification checklist

- [ ] Run preview-login and login-flow regression sources.
- [ ] Run web lint, typecheck, and production build in the later bulk pass.
- [ ] Walk all configured role buttons in English and Arabic on localhost using the existing synthetic accounts; confirm unavailable roles do not appear when their local gate is off.
- [ ] Keep all local passwords private and keep this development convenience removable after preview work ends.
