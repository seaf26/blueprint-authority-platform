# Local Payments preview roles — implementation plan

**Design:** `docs/superpowers/specs/2026-11-09-local-payment-preview-roles-design.md`
**Base:** `5470a1d` on `feature/blueprint-completion`; preserve the current dirty worktree.

## Task 1 — Add deterministic preview identities and scoped grants

**Files:** `apps/api/database/seeders/LocalSiteAcceptancePreviewSeeder.php`, `apps/api/tests/Unit/Site/LocalSiteAcceptancePreviewSeederSafetyTest.php`.

1. Add distinct Consultant QS, Consultant Resident Engineer, and Owner Finance account IDs, logins, and grants.
2. Reuse existing `SITE_PREVIEW_PASSWORD`, local database guard, account-link checks, and grant validation. Extend the grant helper only enough to express the Payment phase and `re-certified` Owner Finance state.
3. Keep permissions role-specific; create no payment or workflow records.
4. Add deferred regression-source assertions for synthetic identities, exact scoped permissions/restrictions, separation, and fail-closed reruns.

## Task 2 — Add temporary EN/AR sign-in shortcuts

**Files:** `apps/web/src/server/auth/preview-login.mjs`, `apps/web/src/server/auth/preview-login.d.mts`, `apps/web/src/lib/i18n/dashboard-locale.ts`, `apps/web/scripts/preview-login.test.mjs`.

1. Add the three `.example.test` emails and role literals.
2. Add English and Arabic button labels.
3. Extend deferred source coverage for the role list, exact email mapping, and temporary local-only gates.

## Task 3 — Record integration checkpoint

Update `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md` with files, behavior, and the deferred verification boundary. No tests, seeders, build, browser walkthrough, or Notion status updates are run in this coding wave.

## Acceptance

- Running the existing guarded `site:preview-seed --accounts-only` creates only the three synthetic identities and their narrowly scoped grants in the local database.
- Full preview seeding adds the role grants under the existing execution appointment; none of the new accounts share identities with the Contractor, Site Engineer, QS, RE, or Owner Finance stages.
- Login shortcuts appear only under the existing preview-login gates and have EN/AR copy.
- Regression sources are added but remain unexecuted for the coordinated bulk verification.

## Coding checkpoint — 2026-11-09

- Added deterministic QS, Resident Engineer, and Owner Finance preview identities to the existing guarded `site:preview-seed` path. Their grants are Contract-scoped and role-specific; Owner Finance is limited to the Payment phase and re-certified IPC state.
- Added local login mappings, EN/AR button copy, updated runbook instructions, and API/web regression sources.
- No account seed, tests, static checks, build, or browser walkthrough has run for this change. The preview queue may be empty until accepted Site quantities and submitted IPC records exist. Keep this slice open for bulk verification.
