# Site daily progress report unsaved-work protection

## Goal

Protect daily report and correction drafts against accidental navigation while preserving immutable report versions and existing upload/submission retry identities.

## Requirements

- Report facts, date, and selected photograph register with the shared dashboard navigation guard.
- Correction reason and correction photograph use a separate dirty key from the initial report.
- Browser exit, same-origin dashboard navigation, and Back/Forward use localized EN/AR confirmation and in-page status.
- A successful issued report clears only the initial draft; a successful correction clears only the correction draft.
- Photo upload alone, incomplete validation, conflicts, denied requests, and uncertain network outcomes do not clear draft state or replace existing retry identities.
- Preserve immutable report history, versioned evidence, current access rules, and existing report facts.

## Acceptance

- Deferred regression covers distinct dirty keys, receipt-bound cleanup, English/Arabic copy, and retained upload/command behavior on errors.
- Authenticated bilingual walkthrough covers a new report, partial upload, incomplete response, successful receipt, correction draft/retry, and navigation cancellation in RTL.
- E-05/W-05 remain open until the complete Site report workflow is verified and independently reviewed.

## Implementation checkpoint — 2026-11-12

Daily report and correction forms now use separate keys in the shared navigation guard and show localized unsaved status/confirmation. Confirmed report/correction receipts clear only their own key. Regression-source assertions were added but not run.
