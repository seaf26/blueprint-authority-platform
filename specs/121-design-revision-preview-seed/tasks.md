# Spec 121 implementation tasks

**Current revision:** `codex/site-grade-d-arabic`; shared checkout contains unrelated user changes that were preserved.

**Task brief:** Add a local-only, idempotent Design revision PDF preview fixture and a separate Design Consultant preview login shortcut. See `spec.md` for exact requirements and IDs.

**Required contracts:** Specs 116 and 120, current `PrivateEvidenceObjectStore`, project-scoped Design grant and current Design appointment checks.

## Task 1 — Seed deterministic Design preview data

**Owned files:** `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`, `apps/api/routes/console.php`.

- [x] Add fail-closed APP_ENV/MySQL/database/loopback/local-filesystem guard and verify the existing synthetic project/Owner relationship before writes.
- [x] Add collision-safe deterministic account, company, Design-only grant, appointment, drawing, draft revision, FileVersion and private PDF object records.
- [x] Use `PrivateEvidenceObjectStore`; reuse only checksum-matching private bytes and discard only an uncommitted object after failure.
- [x] Register the dedicated `design:preview-seed` command without invoking or changing any Site seed command.
- [ ] Add or complete focused API seeder/command regression coverage in a later verification batch if required by the verifier.

## Task 2 — Add Design Consultant local preview login

**Owned files:** `apps/web/src/server/auth/preview-login.mjs`, `apps/web/src/server/auth/preview-login.d.mts`, `apps/web/src/app/(main)/auth/_components/preview-login-buttons.tsx`, `apps/web/src/lib/i18n/dashboard-locale.ts`, `apps/web/scripts/preview-login.test.mjs`.

- [x] Add `design-consultant` → `preview.design-consultant@example.test` behind all existing local preview login gates.
- [x] Add the typed role and localized `Design consultant` label in English and Arabic.
- [x] Extend source contract coverage for the new role and its gated behavior; leave it unexecuted.

## Task 3 — Independent source review and handoff

- [x] A separate reviewer inspected the assigned source against spec 121 without running commands.
- [x] Fix recursive JSON key-order comparison for MySQL-normalized grant/evidence metadata.
- [x] Require the configured `local` filesystem disk driver to be Laravel `local` before storage mutation.
- [x] Update spec intended-file list to include the preview login declaration and button component.

## Deferred verification checkpoint

No tests, lint, typecheck, build, browser walkthrough, validators, git status/diff, or diff-check commands were run, as requested. The source review did not execute commands. Bulk verification remains the next dependency; spec 121 is implemented but not verified end to end. No staging or production action was taken.

**Next dependency:** Run the agreed verification phase, including focused API/Web source coverage and an authenticated local preview after operator environment is configured. Do not mark the task complete until those checks are reviewed.

## Password fallback follow-up

- [x] Prefer non-null `DESIGN_PREVIEW_PASSWORD`; fall back to `SITE_PREVIEW_PASSWORD` only when the preferred variable is unset.
- [x] Require at least 16 characters for the selected value and use a generic error that cannot reveal it.
- [x] Document both API variables under `apps/api/.env`, and require Web `LOCAL_PREVIEW_LOGIN_PASSWORD` in `apps/web/.env.local` to match the selected API setting.
- [x] Add source assertions for preference, fallback, length validation, and absence of password output. Leave them unexecuted.
- [x] Source-only review confirms password fallback fails closed for an explicitly configured empty/short Design password, preview identities update only when their deterministic account links match, the local/MySQL/loopback guard precedes database and storage writes, and no password value is emitted or hard-coded.
- [ ] Keep all tests and checks deferred as requested.
