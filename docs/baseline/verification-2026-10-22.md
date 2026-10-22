# Independent foundation verification — 2026-10-22

## Verdict and boundary

**Locally verified after the corrections in this branch:** the bounded PL-00 repository foundation meets the acceptance boundary in `specs/001-foundation/spec.md`. This is evidence for Seaf's exact-result review, not a PL-00 Done record, a hosted CI result, or a release. PL-01 and PL-10 remain partial. No authentication, protected project journey, five-phase workflow, external provider, or commercial/legal effect was verified or claimed.

Verification started from `9676570ca3c3b2dc91653717fc77504dec480347` on `codex/pl-00-foundation` in the isolated repository. No Git remote was configured. The historical `blueprint-authority-app` remained at `c02d160042dfaa8839fcd839595afdeb0a9457b7` with its 42 pre-existing untracked files; the separate `/Users/seafgamel/Documents/Construction Project` repository was not changed. No push, merge, deployment, Notion update, or provider activation occurred.

## Acceptance evidence

| Boundary | Observed evidence |
| --- | --- |
| Isolated, recoverable source baseline | Feature branch, lockfiles, ignore rules, source and MIT-license manifest, prior-state record, scoped `AGENTS.md` files, and local commit. The upstream Studio Admin commit was checked at `39cbc8fd717716bf7f9a5416a1cf65f0dae1d00f`; its retained MIT notice matched the upstream blob. No remote exists. |
| Native API foundation | Laravel provider/binding and health service/repository were inspected; `/api/v1/health` is the only API route. MySQL migrations for users, cache, jobs, and transactional outbox ran. A reachable authoritative database produced HTTP 200; an unreachable one produced HTTP 503 with the documented envelope. No business CRUD route was found. The default account seeder was disabled. |
| Licensed web shell, theme, safe sample content | Node 22 locked install, typecheck, and production build passed. Runtime HTML for `/dashboard/default`, `/dashboard/crm`, `/auth/v1/login`, and `/chat` returned 200 with a global synthetic-sample notice; `/dashboard/analytics` returned 404. Login displayed no credential input and its buttons were disabled. The upstream Google Tag Manager script was removed. The existing theme bootstrap remained in use. |
| Executable contracts | Draft 2020-12 JSON Schemas were executed with Ajv 8.20.0 and `ajv-formats`; fixture references and the three named unresolved foundation dependencies were checked. Six contract tests and the fixture validator passed. The OpenAPI 200 and 503 health response schemas matched observed JSON. |
| Local and disposable checks | API format, static analysis, tests, Composer audit; web lint, typecheck, build, npm audit; contract tests, validation, npm audit; Docker MySQL/Redis bootstrap, migration, a processed Redis job, and health behavior all passed locally. The checked-in GitHub Actions workflow was parsed and mirrors the commands, but no hosted run was observed. |

## Reproduced commands and outcomes

Commands below ran from the repository root unless a directory is shown. The web and contract Node commands used `/opt/homebrew/opt/node@22/bin` (Node 22.23.2); the default Node 20 does not satisfy the selected web lockfile's `cn` engine.

| Check | Result |
| --- | --- |
| `composer validate --strict --working-dir=apps/api` | Exit 0 after refreshing the lockfile content hash; no dependency version change. |
| `composer install --no-interaction --prefer-dist --no-progress --working-dir=apps/api` | Exit 0; package discovery completed. |
| `composer audit --locked --format=json --working-dir=apps/api` | Exit 0; zero advisories and zero abandoned packages. |
| `composer run --working-dir=apps/api format:check`; `composer run --working-dir=apps/api analyse` | Both exit 0. |
| `php artisan test` from `apps/api` | Exit 0; 6 tests, 9 assertions. |
| `npm ci --ignore-scripts --no-audit --prefix apps/web` | Exit 0, 316 packages after removing the unused `shadcn` generator CLI. |
| `npm audit --audit-level=moderate --prefix apps/web` | Exit 0; zero advisories. The original lockfile had seven high advisories in the generator CLI dependency tree. Its exact MIT CSS import is now vendored with its notice and SHA-256 in `source-manifest.md`. |
| `npm run test:foundation --prefix apps/web`; `npm run typecheck --prefix apps/web` | Exit 0; 2 web foundation tests, and typecheck passed. |
| `npm run lint --prefix apps/web` | Exit 0. Biome reported 613 informational Tailwind-class order diagnostics and one pre-existing warning at `src/lib/highlighter.tsx:96` (`noArrayIndexKey`). No fix was applied to the upstream highlighter. |
| `NEXT_TELEMETRY_DISABLED=1 npm run build --prefix apps/web` | Exit 0 after the final CSS import change; 40 static pages generated and Next's TypeScript check passed. |
| `npm ci --ignore-scripts --no-audit --prefix contracts`; `npm audit --audit-level=moderate --prefix contracts` | Both exit 0; zero advisories. |
| `node --test contracts/scripts/validate-contracts.test.mjs`; `node contracts/scripts/validate-contracts.mjs` | Exit 0; 6 tests passed, then fixture and schema validation passed. The unresolved-dependency omission test was observed failing before the validator fix. |
| `git diff --check` | Exit 0. A bounded scan of tracked files found no private-key or common live-token pattern; this is not a comprehensive secret audit. |

The disposable Compose project `blueprint-verify` used the checked-in pinned MySQL 8.0 and Redis images with host ports **127.0.0.1:43306** and **127.0.0.1:46379**. Both containers became healthy; `mysqladmin ping` succeeded and Redis returned `PONG`. With explicit `DB_CONNECTION=mysql`, `DB_HOST=127.0.0.1`, `DB_PORT=43306`, and `DB_URL=` from `apps/api`, `php artisan migrate --force` ran the four migrations, `migrate:status` showed them applied, and `php artisan test --testsuite=Feature` passed (5 tests, 8 assertions). A deliberately unreachable `DB_PORT=49999` failed with MySQL connection refused; this negative control showed the feature run did not silently fall back to SQLite.

A synthetic `CallQueuedClosure` was enqueued to Redis. Before the worker, the queue length was 1 and the marker was absent. `php artisan queue:work redis --once --stop-when-empty` ran the closure; afterward the marker was `processed` and the queue length was 0. The marker was removed. With `php artisan serve --no-reload` and explicit MySQL environment, `/api/v1/health` returned the OpenAPI-matching 200 `ok` envelope on port 43306 and 503 `unavailable` on port 49999. The `--no-reload` flag matters because Laravel's reload command otherwise filtered the smoke test's shell database overrides when an ignored `.env` existed.

## Corrected findings

1. Health previously sent HTTP 200 when its repository reported unavailable; the response and OpenAPI contract now use 503, with a regression test.
2. The default Laravel seeder created a known sample account; it now creates no account, with a regression test.
3. The fixture contained `projects` while its schema rejected that property, and the validator never executed its schemas. The validator now executes them, checks references, and requires the unresolved-decision labels.
4. Compose and CI originally published an empty-password local MySQL service on all host interfaces. Local Compose and CI service mappings now bind loopback; the exposed disposable project was stopped immediately and recreated with loopback ports.
5. The web shell still loaded upstream analytics and contained misleading sample-account controls. The global sample notice, disabled auth affordances, analytics removal, and synthetic-profile label make the local preview boundary visible.
6. The web generator CLI brought seven high npm advisories solely to supply one stylesheet. The stylesheet and MIT notice were retained verbatim, the CLI was removed, and the final build and audit passed.

## Remaining limits and cleanup

- The GitHub Actions workflow has no observed hosted run, branch protection result, or publication; it cannot be called green CI.
- Local Compose used MySQL 8.0.46; the CI service tag is MySQL 8.4, so database-version parity was not proved.
- The web shell is still an upstream English template with demo routes and sample values. A complete Arabic/RTL journey and the sign-in → permitted projects → project detail journey await accepted identity/project contracts.
- The Laravel `users` migration/model remain framework scaffolding, not an accepted identity schema or live account system. Scope/event contracts and one health route do not establish authorization or five-phase workflow behavior.
- The ignored `apps/api/.env` was present before this verifier ran and was left untouched. Its contents were not inspected; no provider credentials were supplied for these checks.
- The task-owned Docker project, loopback listeners, and temporary probe files were removed after verification; no verification service was retained.
