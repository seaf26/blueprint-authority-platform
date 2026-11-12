# Design revision-status localization report

## Task brief

- **Task:** Verify and finish the localized, bidi-safe Design transmittal revision-choice presentation.
- **Current revision:** `feature/blueprint-completion` at `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- **Owned files:** `apps/web/scripts/design-transmittal-localization.test.mjs` and this report. The existing shared transmittal component and locale dictionary were inspection-only in this task.
- **Required contracts:** repository and Web `AGENTS.md`; the 2026-11-08 full-completion plan; Spec 124 transmittal dashboard criteria; the existing localized Design conventions.
- **Checks allowed:** syntax and focused diff hygiene only; no tests, lint, typecheck, build, browser walkthrough, seed, API, or database command.
- **Next dependency:** the planned coordinated bulk verification, including the focused regression and authenticated English/Arabic Design walkthrough.

## Finding and behavior

The reported gap was already implemented in the shared dirty workspace before this task: the transmittal candidate row maps known Design discipline and revision-status identifiers through the active locale dictionary, preserves unknown API values as fallbacks, renders drawing number/title with automatic direction, and renders the revision code with explicit LTR isolation. Its parent Design page supplies the current English/Arabic locale and root `lang`/`dir` attributes.

No production behavior was duplicated or invented. The focused regression now also protects all supported English/Arabic revision-status labels, user-visible automatic direction for drawing number/title, the parent RTL locale boundary, and LTR revision codes.

## Exact files changed in this task

- `apps/web/scripts/design-transmittal-localization.test.mjs` — strengthened the focused source regression with the root locale-direction and natural-direction row assertions.
- `docs/superpowers/plans/2026-11-08-design-status-localization-report.md` — recorded this checkpoint.

## Existing related shared changes inspected, not modified here

- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/transmittal-composer.tsx`
- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/page.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/package.json`

## Tests added or changed, not run

- `apps/web/scripts/design-transmittal-localization.test.mjs` was extended but not run, per the deferred bulk-test constraint.

## Hygiene checks

- `node --check apps/web/scripts/design-transmittal-localization.test.mjs` — exited 0.
- `git diff --check --no-index /dev/null` for each untracked file listed under “Exact files changed in this task” — emitted no whitespace diagnostics. Its exit status was 1 as expected because `--no-index` compares a file with `/dev/null`.

## Remaining risks

- The regression is a focused source-level presentation contract; it does not replace the required runtime English/Arabic keyboard and responsive browser walkthrough.
- Focused test execution, Web lint/typecheck/build, and the wider bulk verification remain deferred.
- The current tree contains extensive unrelated dirty work and untracked paths; no attempt was made to clean, stage, reset, or alter them.
