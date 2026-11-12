# PL-16 In-App Notice Lifecycle Checkpoint

- **Task:** PL-16 visible in-app notification lifecycle checkpoint.
- **Revision:** `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.
- **Scope:** Site in-app notice persistence, recipient/read state, supported Site workflow hooks, current scoped access, and focused regression coverage. Existing dirty work and `tmp/` were preserved.
- **Acceptance sources:** approved full completion plan `docs/superpowers/plans/2026-11-08-blueprint-authority-full-completion.md`; live PL-16 task record, fetched 2026-11-08 (last edited 2026-11-04); Site notification implementation and tests.

## Accepted coverage map

| Lifecycle area | Current evidence |
| --- | --- |
| Assigned / returned / approved | `RecordSiteNotification` persists recipient-specific rows with a unique dedupe key. Site RFI assignment, meeting action assignment, inspection assignment/reassignment, Grade C correction, Grade A/B decision, drawing review, RFI answer, meeting action completion, and NCR response/review call it from their workflow transactions. Existing feature coverage asserts assignment, RFI answer, Grade D/NCR outcomes, and notification rollback/retry behavior. |
| Overdue | `ScanSiteNotificationDeadlines` materializes stable-key notices for overdue meeting actions, inspections, and NCR deadlines. Existing appointment/Site feature coverage exercises overdue notification timing and scoped recipients. |
| Read and mark-all | `ListSiteNotifications` persists `read_at` per recipient row; mark-all only queries the current account, project, and contract. Existing coverage checks single-item read, mark-all, category filtering, and preferences. |
| Current authorization | Listing and acknowledgement resolve the current customer account and contract, then check the current scoped permission, discipline, record state, and required execution appointment. Existing tests cover revoked grants, expired appointments, and an account with a valid contract grant attempting to read another recipient’s notice. |
| Tenant/recipient isolation | Queries bind notification rows to recipient account, project, and contract. Added regression asserts a separately authorized rival-company account sees an empty inbox while the addressed account’s notice remains unread and unreadable to it. |

## Specific gap and change

The existing adversarial RFI notification test proved that a rival account with its own valid project/contract authority could not mark the original recipient’s notice read, but it did not assert that the rival’s inbox listing excluded that notice. Added the missing inbox assertion to the same scenario. No production behavior change was needed.

## Exact changed paths

- `apps/api/tests/Feature/Site/SiteRfiTest.php` — assert the rival account receives an empty inbox and zero unread count before its denied mark-read attempt.
- `docs/superpowers/plans/2026-11-08-pl16-in-app-notice-report.md` — this checkpoint report.

## Checks and results

- `php -l apps/api/tests/Feature/Site/SiteRfiTest.php` — passed.
- `git diff --check -- apps/api/tests/Feature/Site/SiteRfiTest.php docs/superpowers/plans/2026-11-08-pl16-in-app-notice-report.md` — passed.
- Regression tests were added but **not run**, as instructed. Database checks and broader test suites were not run.

## Remaining delivery limits

This checkpoint does not complete PL-16. The Site inbox is persisted directly in each workflow transaction and has per-recipient read state, but generic outbox consumer/materialization, delivery-attempt records, retry/backoff/lease operations, broad recipient/channel routing, scheduled relay acceptance, and external delivery remain open. Email stays paused; no provider was activated and no real notices were sent. PL-16 remains In progress pending the coordinated verification and owner review required by the approved plan.
