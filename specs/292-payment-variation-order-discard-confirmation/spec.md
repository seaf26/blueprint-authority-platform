# Payment Variation Order discard confirmation

## Goal

Make destructive draft-replacement choices on the Variation Order workspace clear,
keyboard accessible, and consistent in English and Arabic. Keep the current
proposal/revision workflow, command identity, API behavior, and payment gates.

## Acceptance criteria

1. Selecting another proposal version while the current proposal/revision has
   unsaved edits opens the shared in-app `AlertDialog`; it never invokes the
   browser's native `window.confirm`.
2. The dialog explains that the current edits will be discarded and identifies
   the action as switching to another version. Its destructive action replaces
   the form with the selected exact version only after explicit confirmation.
3. Cancelling revision edit while that form is dirty opens the same dialog with
   the discard-current-revision message. Confirmation clears only that form's
   dirty marker and resets the editor; cancellation keeps the entered values.
4. Choosing another version or cancelling a clean editor proceeds without an
   unnecessary dialog.
5. English and Arabic provide a title, discard action, keep-editing action, and
   both contextual explanations. Dialog content uses the active locale and
   direction, with keyboard focus and Escape behavior supplied by the shared
   AlertDialog component.
6. This presentation change does not alter Variation Order records, command
   retries, role authorization, file-evidence claims, or payment eligibility.

## Owned files

- `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/payments/variation-orders.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/payment-variation-orders.test.mjs`
- `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`
- `AGENTS.md`

## Verification

Add source regression assertions for the shared dialog, localized RTL/LTR
content, confirm/cancel intent handling, and removal of native confirmation.
Do not execute checks in this coding batch; include this source in the final
Web lint/typecheck/build and authenticated English/Arabic interaction pass.
W-05 and the associated Payments tasks remain open until that pass and review.
