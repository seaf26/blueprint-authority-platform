# Design workflow reconciliation report

**Date:** 2026-11-08
**Current revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` (`feature/blueprint-completion`)
**Disposition:** bounded implementation checkpoint only; no task is accepted or marked Done.

## Task brief

- **Task IDs inspected:** D-02, D-03, D-04, D-05, D-06, and W-02.
- **Owner scope:** reconcile the existing Design register/revision, transmittal, comment, sign-off/freeze, dependency/blocker, and dashboard work against the live task records and local specs; add only a verified UI acceptance gap.
- **Required contracts:** `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`; Design OpenAPI; local specs 044–052, 124, 153–169; and the live Notion records for the six task IDs.
- **Owned change:** localized presentation of known Design discipline and revision-status values in the existing transmittal composer, including bidirectional handling for title and revision-code display.
- **Checks allowed for this checkpoint:** syntax and diff hygiene only. Tests, lint, typecheck, build, browser walks, database work, and contract validation remain deferred.
- **Next dependency:** the coordinated bulk verification batch, followed by the required authenticated EN/AR Design walkthrough against synthetic persisted records.

## Reconciliation findings

The live Notion records were read without changing their status or evidence. Their current dispositions remain: D-02 In progress, D-03 Unverified, D-04 In progress, D-05 Review, D-06 Unverified, and W-02 In progress.

| Task | Reconciled state in this pass | Result |
| --- | --- | --- |
| D-02 | Existing drawing-register, revision reservation, exact-evidence, current-write-authorization, and related UI slices already cover the inspected local scope. | No new D-02 behavior added. |
| D-03 | Existing create/issue/receipt command paths and the transmittal composer were present. The candidate-revision cards displayed raw discipline and status tokens in Arabic. | Localized that presentation-only gap. |
| D-04 | Existing comment inbox/detail/action workspace and local-preview grants were already present in the worktree. | No new D-04 behavior added. |
| D-05 | Existing technical sign-off, CEO decision, freeze/readiness, and preview-role slices were present. | No new D-05 behavior added. |
| D-06 | The scoped, read-only coordination-dependency panel and its server projection/regression source were already present. | No new D-06 behavior added. |
| W-02 | The browser path now keeps known Design candidate labels localized in the transmittal-selection step, rather than exposing canonical API tokens. | Bounded W-02 localized-flow improvement only. |

## Behavior added

The transmittal composer now renders known Design disciplines and revision states from its English/Arabic dictionaries. It preserves unknown values exactly as returned by the API, uses automatic direction for drawing titles, and renders revision codes as left-to-right technical values. No API request, role, grant, appointment, revision selection, idempotency key, exact-version reference, transmittal issue/receipt rule, or workflow state changed.

## Exact changed files for this checkpoint

- `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/transmittal-composer.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/design-transmittal-localization.test.mjs`
- `apps/web/package.json` (registers only the new focused regression in `test:foundation`)
- `docs/superpowers/plans/2026-11-08-design-workflows-report.md`

The working tree already contained extensive intentional changes before this checkpoint. Those changes were preserved; this report lists only the files changed by this bounded pass.

## Tests and hygiene

Written but **not run**:

- `apps/web/scripts/design-transmittal-localization.test.mjs` — protects the localized discipline/status presentation and revision-code direction in the transmittal candidate list.

Executed hygiene only (not tests):

```text
node --check apps/web/scripts/design-transmittal-localization.test.mjs
node -e 'JSON.parse(require("node:fs").readFileSync("apps/web/package.json", "utf8"));'
git diff --check -- apps/web/src/app/(main)/dashboard/projects/[projectId]/design/transmittal-composer.tsx apps/web/src/lib/i18n/dashboard-locale.ts apps/web/package.json
```

All three commands exited successfully. No test, lint, typecheck, build, browser, seed, migration, API, contract, or database command was run.

## Remaining decisions and gates

- **D-02:** drawing-number prefix/namespace warning policy remains unselected; MySQL/concurrency and bilingual browser evidence remain deferred.
- **D-03:** review SLA duration/calendar, reviewer aggregation, delivery, and signature behavior remain unresolved. No clock or automatic approval was introduced.
- **D-04:** markup/meeting-reference and delivery policy remain unresolved; full browser lifecycle verification is pending.
- **D-05:** the decision-history read/export contract, MySQL concurrency evidence, accepted-pin/historical Tender-read gates, dependencies, and Owner review remain open.
- **D-06:** dependency closure, resolution history, queue ageing/SLA/digest behavior, exact-history export, and any freeze effect remain unapproved and unavailable.
- **W-02:** authenticated English/Arabic end-to-end workflow evidence against persisted synthetic records, the full bulk checks, and Owner review remain required.

## Next dependencies

1. Run the coordinated bulk verification, including the new focused Web regression, relevant API/contract checks, lint/typecheck/build, and scoped MySQL checks.
2. Seed only the guarded local synthetic Design data when its local MySQL and Owner/project prerequisites are available.
3. Perform the authenticated EN/AR browser walkthrough for Consultant Document Controller, Owner Document Controller, Owner Technical Reviewer, and Owner CEO roles, including denied and unavailable states.
4. Record verified evidence only after those checks, while leaving Notion task status unchanged pending Owner review.
