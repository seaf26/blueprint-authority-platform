# Local Owner Tender evaluator preview sign-in

## Purpose

Provide a distinct synthetic Owner Technical Evaluator identity for exercising Tender prequalification and technical-review pages without using the Owner Procurement account.

## Scope

- Add `owner-technical-evaluator` to local preview login roles.
- Provision a dedicated synthetic account under the existing synthetic Owner company.
- Grant only Tender-scoped `tender.prequalification.evaluate` and `tender.evaluation.score` permissions.
- Open `/dashboard/tenders/technical-review` after preview sign-in.
- Add English and Arabic button labels and keep the existing local auth guards.

## Safety boundaries

- Preview sign-in remains gated by explicit development configuration and local host/API checks.
- The account is created only by the existing seeder guarded to the loopback local preview MySQL database.
- The evaluator account does not receive procurement, committee attendance, financial opening, award approval, or setup permissions.
- The Owner Procurement preview identity remains available as a separate account.

## Acceptance

- The login role is present in the server allowlist, shared TypeScript role, destination map, and both locale dictionaries.
- The seeder creates a distinct login/account and exact Tender-scoped grants for evaluation only.
- Regression sources assert the identity, permissions, and destination while existing roles retain their current behavior.

## Verification status

Regression sources have not been run. The guarded Tender seeder completed on 2026-11-12 and created the synthetic Owner evaluator identity and Tender records in the local database. Include them in the coordinated Web/API bulk pass and authenticated Owner evaluator walkthrough. This local test fixture does not close a Notion task.
