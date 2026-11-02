# Tasks — API route/OpenAPI coverage

- [x] Record the scoped brief, ownership boundary, required contracts, starting revision, and local-only status.
- [x] Capture the public Laravel `api/v1` method/URI/name inventory and add a focused Laravel drift regression.
- [x] Register a Node-only aggregate/phase route-coverage validator with a versioned unresolved-gap registry.
- [x] Correct existing Site aggregate OpenAPI registrations to use the external `/api/v1/...` path prefix without changing phase-operation semantics.
- [x] Run focused API, route-coverage, aggregate-integration, OpenAPI-lint, and diff checks.
- [x] Complete fresh independent review; replace the vacuous fixture-drift check and fail closed for malformed or duplicate exception entries.
- [ ] Obtain Seaf's exact-result acceptance; no owner acceptance or story completion is implied by these local checks.

## Independent verification checkpoint — 2026-10-28

- **Scope:** local, uncommitted work on `feature/site-rfi-answer-inspection-link`; no remote, deployment, database mutation, accepted-evidence pin, or owner-state action.
- **Confirmed corrections:** removed the vacuous Laravel self-comparison; the remaining focused test directly compares the live route collection with the committed inventory, which is the meaningful drift guard. The exception registry now rejects missing reasons and duplicate issue keys instead of silently accepting them.
- **Node runtime:** the local brief now names the bundled Node `v24.19.0` runtime, which satisfies the repository's Node `>=22` requirement. CI remains Node 22.
- **Open dependency:** the PL-01 accepted-evidence registry remains separately owner-gated. Its known stale-pin reports are not route-coverage evidence and were not changed.

## Local fix and runtime checkpoint — 2026-11-02

- **Revision/environment:** local `main` at `fb0e0412ea3983f6aad5d651dd039aab97bcfc7e`; changes are uncommitted. No push or deployment.
- **Registration routes:** confirmed both the Next.js `POST /api/tenders/{tenderId}/register` route and Laravel `POST /api/v1/tenders/{tenderId}/commands:register` endpoint already exist. The UI route checks trusted origin, CSRF, authenticated session, exact versions and idempotency; the Laravel route derives the current actor. No duplicate route was added.
- **Entitlement regression:** Site-team feature tests now seed synthetic active subscriptions for the Contractor and Consultant so existing company mutation gates remain enforced while valid workflow cases can proceed.
- **Runtime:** Herd updated PHP 8.3 to 8.3.36 and installed Node 22.23.4. `herd isolate-node 22` added the repository `.nvmrc`. The shell's global Node still resolves to Homebrew 20.20.2; project verification used Herd's Node 22.23.4 binary. Existing processes were not restarted.
- **Passing checks:** `php artisan test` — 571 tests / 4,763 assertions; focused route/entitlement/site-team tests — 26 / 315; `node --test scripts/tender-register-route.test.mjs` — 2/2; web foundation tests — 166/166; contracts test suite exited 0; Composer audit and web npm audit — no advisories; PHPStan changed-file analysis — 0 errors; changed-file Pint and `git diff --check` passed. Temporary Redis on loopback was stopped after the suite.
- **Unrelated formatting debt:** full `composer format:check` still reports existing formatting differences in `bootstrap/app.php`, `app/Modules/Site/Services/ListScopedDailyProgressReports.php`, and `routes/console.php`; these files were not changed.
- **Owner acceptance:** exact-result review is still required; no story completion is implied.
