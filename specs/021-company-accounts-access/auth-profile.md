# PL-02 authentication profile

## Approved implementation profile

- **OAuth server:** Laravel Passport 13.x using the existing Laravel `User` principal.
- **Login:** email/password through Passport's password grant, for the approved server-side Next.js BFF use case.
- **Authorization Code:** public OAuth client with mandatory PKCE `S256`; the API rejects missing or non-`S256` authorization requests before consent.
- **Access decisions:** Passport bearer JWTs authenticate the principal only. Each protected customer endpoint resolves the Identity-owned `User` to `CustomerAccount` link and evaluates active company/account state and current scoped database grants. JWT scopes are never business permissions.
- **Refresh/logout:** Passport refresh tokens rotate and are revoked after use. `POST /api/v1/session/logout` revokes the current access token and its linked refresh token in one transaction.
- **Project boundary:** Identity reads only the `ProjectReadReferenceReader` interface. The default implementation denies; a future Projects adapter supplies permitted project labels without Identity reading or writing Projects tables.

## Token configuration and deployment gate

`IDENTITY_ACCESS_ACCESS_TOKEN_TTL_MINUTES` and
`IDENTITY_ACCESS_REFRESH_TOKEN_TTL_MINUTES` are the only runtime lifetime
settings. Their production values are **owner review required**. An HTTP
production runtime with either value unset fails to boot instead of inheriting
Passport's one-year package default. The 15-minute access and 120-minute
refresh fallbacks exist only in non-production development and tests; they are
not approved production values.

Passport signing keys and OAuth client records are intentionally absent from
source. Generate keys and register confidential password/BFF clients only in a
deployment-specific secret and database provisioning process after owner review.

## Next.js BFF dependency

The Next.js BFF keeps Passport credentials in the Identity-owned encrypted
`identity_bff_sessions` store, addressed by a random opaque handle. The browser
receives only that handle in a `__Host-` `HttpOnly`, `Secure`, `SameSite=Lax`
cookie, plus a separate `Secure`, `SameSite=Strict` CSRF cookie. Neither access
nor refresh tokens are returned by the browser-facing login, callback, refresh,
logout, or session-status routes.

`GET /api/auth/authorize` creates a short-lived HttpOnly authorization
transaction cookie containing only an opaque handle. Identity persists the
random state hash and encrypted S256 verifier server-side. `GET /api/auth/callback`
atomically verifies and consumes that transaction, then clears its cookie before
exchanging the code server-side. `POST /api/auth/refresh` and
`POST /api/auth/logout` require same-origin and double-submit CSRF checks;
refresh rotates the server-held Passport credentials atomically and a failed
or replayed refresh deletes the BFF session. `GET /api/auth/session` reports
only an authentication boolean and clears inactive cookies after an expired or
revoked server session. An expired access token may still be replaced through
the server-side refresh route while its linked refresh token remains current.

Identity's `/api/internal/bff/*` routes require the env-only
`IDENTITY_ACCESS_BFF_SHARED_SECRET`. The BFF also requires deployment-provided
`IDENTITY_API_BASE_URL`, `PASSPORT_BFF_CLIENT_ID`, and
`PASSPORT_BFF_REDIRECT_URI`; the password route additionally requires
`PASSPORT_BFF_CLIENT_SECRET`. None have source defaults, and test values are
synthetic. The Passport authorization consent page remains a server-rendered
`web` route using Laravel CSRF; `/oauth/token` remains an OAuth endpoint, not
a browser session endpoint.

## Verification limits

Feature tests generate temporary Passport keys and OAuth clients inside the
test database and remove the local test keys in teardown. Verification uses
SQLite in-memory tests. MySQL-specific migration and runtime behaviour remain
for independent environment verification.

On 2026-10-25, focused Passport/Identity feature tests passed (10 tests, 51
assertions), the complete API suite passed (24 tests, 79 assertions), Pint and
PHPStan passed, and the contract validator passed. The untouched web
foundation-safety test passed (2 tests). Web lint and typecheck could not run:
after two clean `npm ci` attempts the workspace had no `node_modules/.bin` and
the Next package lacked its required `dist/server/require-hook` module; the
direct Biome executable also failed to spawn from this volume with system error
`-88`. These are local dependency/execution-environment limitations, not a
claim of a clean web lint/typecheck result.
