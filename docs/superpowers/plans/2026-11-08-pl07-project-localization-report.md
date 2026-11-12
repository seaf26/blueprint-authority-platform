# PL-07 Project Localization Checkpoint

- **Task:** PL-07 — Egypt project defaults, currency/timezone, Arabic/English, and RTL configuration.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.
- **Scope:** Safely disclose already-recorded project regional settings through the existing authorized project-detail read and render them on the localized project overview. Existing worktree changes and `tmp/` were preserved.
- **Acceptance sources:** approved full completion plan `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`; PL-07 task record fetched 2026-11-08; `contracts/schemas/project.schema.json`; `specs/079-project-create-runtime/brief.md`.

## Acceptance map

| PL-07 requirement | Checkpoint evidence |
| --- | --- |
| Existing project timezone and currency remain authoritative | Projects already persist `settings_version`, timezone, and 3-letter currency. The Projects reader supplies those existing values; no migration, default, or write path was added. |
| Current scoped project access controls disclosure | The existing `GET /api/v1/projects/{projectId}` authorization remains unchanged. Settings are returned only after the current permitted-project check succeeds; inaccessible projects still use the existing safe not-found response. |
| English/Arabic and RTL presentation | The project overview retains its selected dashboard `lang` and `dir`, adds bilingual dictionary labels, and displays timezone/currency technical values LTR so they remain readable in Arabic. |
| Canonical IDs and status semantics remain unchanged | Project ID and record version stay unchanged. The API does not return a new lifecycle status, alter stored quantities, or relabel an existing project. |
| Contracts and fixtures stay aligned | OpenAPI now distinguishes minimal project-list records from authorized project-detail records with closed regional settings. The existing project schema supplied the settings shape; the authorized project-detail fixture and contract validator now require those exact values. |

## Exact changes

- `apps/api/app/Modules/IdentityAccess/Projects/ProjectReadReference.php`
- `apps/api/app/Modules/Projects/Services/EloquentProjectReadReferenceReader.php`
- `apps/api/app/Modules/IdentityAccess/Http/Controllers/PermittedProjectController.php`
- `apps/api/tests/Feature/Projects/ProjectReadRuntimeTest.php`
- `apps/api/tests/Feature/IdentityAccess/PassportAuthenticationTest.php`
- `contracts/openapi/v1.yaml`
- `contracts/fixtures/identity-project-api.fixture.json`
- `contracts/scripts/validate-api-contracts.mjs`
- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/src/server/auth/dashboard-data.d.mts`
- `apps/web/scripts/dashboard-data.test.mjs`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/page.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/project-regional-settings.test.mjs`

## Tests and checks

- Added API feature assertions for the authorized project detail’s settings version, timezone, and currency.
- Added BFF parsing assertions for the closed settings object and a focused source regression for the English/Arabic RTL overview.
- Tests were **not run**, and no database command was run, as instructed. Coordinated bulk verification remains deferred.
- `php -l apps/api/app/Modules/IdentityAccess/Projects/ProjectReadReference.php && php -l apps/api/app/Modules/Projects/Services/EloquentProjectReadReferenceReader.php && php -l apps/api/app/Modules/IdentityAccess/Http/Controllers/PermittedProjectController.php && php -l apps/api/tests/Feature/Projects/ProjectReadRuntimeTest.php && php -l apps/api/tests/Feature/IdentityAccess/PassportAuthenticationTest.php` — passed.
- `node --check src/server/auth/dashboard-data.mjs && node --check scripts/dashboard-data.test.mjs && node --check scripts/project-regional-settings.test.mjs` — passed.
- JSON parse of `contracts/fixtures/identity-project-api.fixture.json` — passed.
- `git diff --check` over the scoped API, contract, and Web paths — passed. Report trailing-whitespace scan — passed.

## Remaining owner decisions

PL-07 is not complete. The accepted project-create contract remains blocked: it does not choose the create payload, lifecycle status, initial timezone/currency/locale defaults, audit/outbox event, or idempotency behavior. There is also no persisted project UI-locale field. This slice therefore presents the active dashboard language alongside the stored project timezone/currency; it does not claim that a project selects a user’s interface language. No Egypt default was invented and no KSA/legacy project was relabelled.
