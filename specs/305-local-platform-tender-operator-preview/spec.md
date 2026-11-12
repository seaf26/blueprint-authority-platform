# Local Platform Tender Operations preview sign-in

## Purpose

Give the developer a deterministic, synthetic local identity that opens the existing Tender setup workspace. This enables role-specific UI checks without sharing the Owner's account or changing production authentication.

## Scope

- Add a `platform-tender-operations` shortcut to the local preview sign-in page.
- Provision its synthetic user, Platform company, active account, distinct local grantor account, and exact Tender setup grant in `LocalTenderModulePreviewSeeder`.
- Scope the grant to the synthetic Platform company with only `tender.setup.manage` and the existing exact Tender restrictions.
- Open `/dashboard/tenders/setup` after sign-in; existing API authorization remains authoritative.
- Provide English and Arabic labels.

## Safety boundaries

- Preview credentials are available only when preview login is explicitly enabled in development and the request/API hosts are local.
- The seeder remains restricted to the loopback local preview MySQL database and requires the configured private preview password.
- The identity and grant are synthetic local fixture data. No live Platform access, protected account, or production credentials are created.
- The role receives no bid-opening, evaluation, financial, or award permission.

## Acceptance

- The local login page lists the role only in an enabled local preview environment.
- Its shortcut establishes a session through the existing local auth flow and opens Tender setup.
- The seeded identity has only an active Platform-company-scoped `platform-tender-operations` grant for `tender.setup.manage`.
- The shortcut has EN/AR copy and appears in the shared PreviewLoginRole type.
- Existing local-host, environment, and synthetic-email guards continue to govern the flow.

## Verification status

Regression source has not been run. The guarded Tender seeder completed on 2026-11-12 and created the synthetic Platform operations identity and Tender records in the local database. Include it in the coordinated Web/API bulk pass and authenticated Platform-operator browser walkthrough. This helper does not close a Notion workflow task.
