# T-06 / PL-16 Tender technical evaluator assignment notices

When Owner Procurement configures a Tender's technical evaluation, notify only the explicitly assigned committee accounts through the persistent in-app Project Notifications inbox. The fixed notice opens the Tender's technical evaluation workspace and exposes only its code and server occurrence timestamp.

The notice is written in the same database transaction as the versioned configuration and transition event. Resolution binds the exact outbox event, configuration ID/version, current Tender package version, current committee roster, active recipient account, and current `tender.evaluation.score` grant. A changed package/configuration, removed assignment, inactive account, or revoked grant suppresses it from list/open/read. Configuration replay does not create another notice; criteria-only addendum amendment does not re-notify unchanged committee members.

English and Arabic inbox copy is fixed. The projection carries no prices, bid evidence, scores, criteria, reasons, bidder or competitor details. No email, opening, award, or LOA behavior is introduced.

The technical review destination renders the assignment notice from the scoped Project Notifications inbox. It filters to the committee-assignment code and offers per-notice read control only; it does not expose a project-wide “mark all read” action from this Tender-scoped view. Accounts without current inbox authority do not see an inaccessible inbox panel.

Regression sources cover transactional creation, explicit recipient and current-grant suppression, strict destination validation, API/BFF/OpenAPI alignment, bilingual panel copy, and display in the assigned committee's technical review workspace. Tests and validators are deferred to the coordinated bulk pass; T-06, PL-16, and W-05 remain open.
