# Local Design revision evidence preview seed — Implementation Plan

> **For agentic workers:** Implement the ordered tasks in `tasks.md`. Preserve the shared checkout and all unrelated edits. The user explicitly deferred every verification command listed in the spec.

**Goal:** Provide an idempotent local-only Design Consultant login and synthetic PDF revision that exercises spec 120 through its real exact-revision authenticated stream.

**Architecture:** A dedicated Laravel seeder creates only one Design identity, one Design grant and appointment, and the exact drawing/revision/FileVersion fixture. It verifies the existing synthetic project/Owner prerequisite and stores bytes through `PrivateEvidenceObjectStore`. The existing local preview-login mechanism receives one new Consultant role key and localized label; its guards remain unchanged.

**Tech Stack:** Laravel/PHP, existing MySQL and private local object-store abstractions, Next.js server-side preview login, TypeScript locale dictionaries, Node source-contract tests.

**Spec:** `specs/121-design-revision-preview-seed/spec.md`

## Global constraints

- Run no tests, lint, typecheck, build, browser walkthrough, validators, or diff checks in this batch.
- Do not edit `.env` files, expose password values, use production database/storage, or change existing Site seed behavior.
- Keep the revision in draft and do not add approvals, signoffs, acknowledgements, comments, or Site records.
- Preserve immutable FileVersion metadata and fail closed on deterministic ID/email conflicts.
- Keep login role choices behind existing development, local host/API, and preview password gates.

## Review focus

- Wrong database or host is rejected before a DB/storage write; pin by source coverage.
- A colliding deterministic ID/email does not get rewritten; pin by source coverage.
- Existing private bytes with wrong checksum fail without overwrite; pin by source coverage.
- Consultant login identity alone does not grant Design access without current scoped grant and appointment; encode only the accepted narrow rows and rely on existing request authorization.
- Local preview role label and password exchange stay server-side and under existing gates; pin by source coverage.
- Explicit Design password configuration wins; only an unset Design password falls back to Site preview password, and the selected value is length-checked without logging; pin by source coverage.

---

### Task 1: Seed deterministic Design preview data

**Files:**
- Create: `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`
- Modify: `apps/api/routes/console.php`
- Test: source assertions in `apps/web/scripts/preview-login.test.mjs` are not sufficient for API seed semantics; add a focused API seeder/command test only if it can be written without running it in this batch.

**Requirements:** Follow the exact IDs, environment guard, prerequisites, grant, appointment, PDF chain, idempotency and cleanup contract in spec 121. Use `PrivateEvidenceObjectStore` for bytes. Register only `design:preview-seed`; do not chain Site seeders.

- [ ] Add the fail-closed local MySQL/database/loopback and prerequisite checks before mutation.
- [ ] Add exact-owner identity checks and collision-safe ensure methods for company, account, login User, project grant, appointment, drawing, revision, and FileVersion.
- [ ] Build valid clearly synthetic PDF bytes, calculate SHA-256, store/reuse through the private store abstraction, and record matching metadata/evidence references.
- [ ] Add storage cleanup only for an uncommitted object after failed persistence; do not implement destructive reset.
- [ ] Register `php artisan design:preview-seed` in `apps/api/routes/console.php`.
- [ ] Add unexecuted focused tests/source assertions if API test setup can demonstrate environment refusal, idempotency, and exact-scope rows without touching a persistent local DB.

### Task 2: Add Design Consultant preview login role

**Files:**
- Modify: `apps/web/src/server/auth/preview-login.mjs`
- Modify: `apps/web/src/server/auth/preview-login.d.mts`
- Modify: `apps/web/src/app/(main)/auth/_components/preview-login-buttons.tsx`
- Modify: `apps/web/src/lib/i18n/dashboard-locale.ts`
- Modify: `apps/web/scripts/preview-login.test.mjs`

**Requirements:** Add only the `design-consultant` role key mapped to `preview.design-consultant@example.test`, localized label `Design consultant` / Arabic equivalent, and preserve every existing role and gate. Password remains `LOCAL_PREVIEW_LOGIN_PASSWORD` on the Web side.

- [ ] Include the role in preview role enumeration only when all current gates pass.
- [ ] Return only the fixed synthetic email and configured password from the existing server-side credential helper; no password value is embedded.
- [ ] Extend source assertions for the exact email, role gate, label localization, Design-password preference/Site-password fallback, selected-value length check, and absence of credential output. Do not execute the test.

### Task 3: Independent source review and handoff

**Files:** Review only the files above and `specs/121-design-revision-preview-seed/*`.

- [ ] Review implementation and spec/task consistency without running diff checks, tests, lint, typecheck, build, validators, or browser automation.
- [ ] Fix only concrete findings within the assigned scope.
- [ ] Leave bulk verification explicitly deferred and report exact file paths, IDs, seed command, credential setup instructions without secret values, and deferred checks.
