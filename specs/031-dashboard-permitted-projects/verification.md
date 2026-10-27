# Dashboard permitted projects — verification

## State

Implemented locally on `feature/dashboard-login-action-gates`, based on working-tree HEAD `eacc924a9a18b895b1e87480dfb3854ac8e0a690`. This checkout had extensive pre-existing uncommitted work; it was preserved. This is a partial dashboard integration, not an accepted project task or complete dashboard workflow. No push, merge, or deployment was performed.

## Evidence

| Check | Result |
| --- | --- |
| Frontend foundation tests | 14 passed, including six permitted-project/session cases |
| Next route type generation and TypeScript | Passed |
| Biome on changed dashboard/data/test/package files | Passed |
| Whole-repository `npm run check` | Fails on existing unrelated diagnostics across the template; it reports hundreds of existing formatting/nursery findings and unrelated errors. The focused check for the changed files passes. |
| API suite | 113 tests, 417 assertions passed |
| PHPStan / Pint | Passed, 0 errors / format check passed |
| Contract suite | 359 tests passed |
| Contract validation | Passed |
| Next.js production build | Passed; dashboard routes compile as dynamic server-rendered routes |
| Authenticated browser/API check | Not run; local identity service and seeded user availability have not been verified |

## Behavior

- The server reads the opaque session handle from the HttpOnly cookie and obtains credentials from Identity's internal BFF session endpoint.
- Access tokens nearing expiry are refreshed and rotated on the server. If another request wins the rotation, the loader re-reads the current server-side session. An API 401 triggers one refresh and retry.
- The loader calls only the permission-filtered project list endpoint with `cache: no-store` and maps the response to `id`, `label`, and `recordVersion`.
- The dashboard renders an empty state, a generic unsupported-account state, an unavailable state, or the currently permitted project list with a next-page cursor.
- The sample dashboard metrics were removed from the home page; there is no claim that the rest of the admin template is live business data.

## Remaining limits

- An authenticated local end-to-end check is pending; the page has only been checked with injected data tests and compile/type checks so far.
- There is no project detail page or live Design workflow screen yet.
- The full `biome check` baseline is not clean; only changed files pass their focused check.
- API tests use SQLite. MySQL runtime/migration behavior remains unverified.
- Owner review is pending. Do not mark the project or a source story complete.

## Independent web-integration audit — 2026-10-27

- **Scope and safety:** reviewed the web BFF and dashboard integration without opening the shared browser, changing `.env.local`, starting or stopping a listener, using MySQL, or making a live Identity request. The result is static and test-backed verification only; it is not a live authenticated end-to-end confirmation.
- **Authenticated-boundary review:** browser login submits credentials only to same-origin `/api/auth/login`; browser session responses contain only `authenticated`. The BFF stores Passport credentials behind the HttpOnly `__Host-blueprint-session` handle, and dashboard layout/server loaders revalidate that handle before calling permission-filtered APIs. The project list renders the server-returned scoped data and does not use a browser-held JWT.
- **Action-route review and fix:** protected BFF mutations require same-origin double-submit CSRF. The BFF issues the readable `blueprint-csrf` cookie, while nine Site action forms still read obsolete `csrf_token`, so their requests would have been rejected. Replaced those reads with `blueprint-csrf` and added a regression test covering every affected Site form. Formatted only the nine touched forms.
- **Test-only repair:** `site-correction-resubmission-form.test.mjs` had asserted a previous local variable spelling rather than the actual server-derived capability gate. It now asserts the gate and its immediate form rendering; no production behavior changed.

| Check | Result |
| --- | --- |
| `node --test scripts/site-dashboard-routes.test.mjs` | Passed: `18/18`, including the BFF-CSRF form regression. |
| `node --test scripts/*.test.mjs` | Passed: `149/149`. Node reports non-failing module-type warnings for two existing `.js` ESM helpers. |
| `npm run test:foundation` | Passed. |
| `npm run lint` | Passed with `13` existing warnings. |
| Focused `biome check` for the two tests and nine touched forms | Passed. |
| `npm run typecheck` | Passed. |
| `npm run build` | Passed: optimized Next.js production build and all route compilation. |
| `git diff --check` | Passed. |

### Repository-wide Biome baseline

- `npm run check` remains red with `68` errors, `13` warnings, and `610` infos across the 415-file repository. The checked 11-file audit slice is clean; the wider formatting/import diagnostics are outside this change and were not bulk-formatted.
