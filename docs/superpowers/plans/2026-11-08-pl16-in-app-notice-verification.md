# PL-16 In-App Notice Checkpoint Verification

- **Scope:** Independent review of the rival-account inbox-listing regression and the PL-16 in-app notice checkpoint report only.
- **Checkout:** `/Users/seafgamel/Documents/Construction Project/blueprint-authority-platform-pl14`, branch `feature/blueprint-completion`, revision `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3`.
- **Preservation:** Existing dirty paths and `tmp/` were left untouched; no database, Notion, Git, journal, or external actions were performed.

## Findings

- The rival account is a separate Consultant company/account with its own login identity, active execution appointment, and active `site.rfi.receive` grant scoped to the same project and contract. It therefore has valid same-project authority for the test scenario.
- The inbox query filters rows by the current account ID, project ID, and contract ID before applying row-level permission checks. It cannot list the notice addressed to the original account for the rival account.
- The added assertion checks a successful inbox response with `data.items` equal to `[]` and `data.unreadCount` equal to `0`, then retains the existing denied mark-read assertion and confirms the original row remains unread.
- The checkpoint report accurately leaves generic outbox consumer/materialization, delivery-attempt tracking, broader routing, scheduled relay acceptance, and provider delivery open. It says email remains paused and does not claim PL-16 complete.
- No defects were found in the reviewed assertion or report; no fixes were needed.

## Checks

- `php -l apps/api/tests/Feature/Site/SiteRfiTest.php` — passed.
- `git diff --check -- apps/api/tests/Feature/Site/SiteRfiTest.php` — passed.
- Verification-note whitespace check — passed.
- Tests were **not run** as instructed. Database-backed behavior remains unverified in this checkpoint.

## Limits

This review covers only the added inbox-listing assertion and the associated checkpoint report. It does not independently accept the broader PL-16 lifecycle or complete outbox, delivery, or email requirements. PL-16 remains In progress.
