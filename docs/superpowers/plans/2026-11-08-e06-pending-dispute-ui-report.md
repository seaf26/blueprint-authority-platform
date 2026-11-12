# E-06 pending-dispute UI checkpoint

## Brief

- **Task ID:** W-05 / E-06 presentation checkpoint.
- **Owned files:** the Site inspection receipt presentation and its focused source regression under `apps/web`, plus this report only.
- **Contracts/specs:** `specs/098-site-grade-dispute-intake/{spec.md,verification.md}` and `specs/114-site-grade-dispute-receipt-history/{brief.md,verification.md}`.
- **Current revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.
- **Next dependency:** a separately accepted Resident Engineer/Owner adjudication and any linked dependent-inspection release rule; neither is implemented or implied here.

## Factual result

The existing receipt already exposed only the persisted `submitted` receipt, submission time, original Grade C/D, and exact original decision reference. Its visible status did not say that the receipt was pending review, so implementation was required: the receipt now renders the existing `submitted` status as `Submitted · Pending review` (with equivalent Arabic copy). Independent source review also found that its immutable dispute reference was only used as a React key, not displayed; the receipt now renders that server-provided reference in an LTR bidi-isolated field. The receipt-only copy also states that it neither shows nor creates an adjudication decision or work release. No adjudication, outcome, payment, work-release, dependent-inspection command, API, contract, database, or seed behavior was added.

## Changed files

- `apps/web/src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/site-grade-dispute.test.mjs`
- `docs/superpowers/plans/2026-11-08-e06-pending-dispute-ui-report.md`

## Checks

- Scoped source inspection confirmed that the receipt projection accepts only persisted `submitted` items with their original Grade C/D and immutable original decision reference, and the page renders both immutable references in LTR bidi-isolated fields.
- The focused source regression guards the visible `Submitted · Pending review` state, the explicit no-adjudication/no-work-release receipt boundary, and both EN/AR pending-review and receipt-reference strings. It is source coverage only; it was not executed under the batch freeze.
- `node --check apps/web/scripts/site-grade-dispute.test.mjs` — passed (syntax only; the test was not executed).
- `git diff --check -- apps/web/src/app/(main)/dashboard/site/inspections/[inspectionId]/page.tsx apps/web/src/lib/i18n/dashboard-locale.ts apps/web/scripts/site-grade-dispute.test.mjs docs/superpowers/plans/2026-11-08-e06-pending-dispute-ui-report.md` — passed.
- Test execution, lint, typecheck, build, browser, API, DB, seed, and contract suites are deferred by the current batch freeze; no pass result is claimed.

## Acceptance still open

- W-05/E-06 remains open pending the frozen verification gates, broader acceptance, and owner review. This is not a completed adjudication or work-release workflow.
