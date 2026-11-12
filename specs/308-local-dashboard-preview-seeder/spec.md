# Local dashboard preview seeder

## Purpose

Recreate the synthetic role accounts and workflow records used by the local
dashboard preview with one explicit, guarded Laravel seeder command.

## Seed order

1. Tender seeds the shared preview Owner, Contractor, Project, publication, and
   Tender identities.
2. Design adds its exact-version drawing and review fixture to that Project.
3. Site creates the synthetic Contract, acceptance records, role accounts,
   scoped grants, and awarded-team roster while keeping activation gated.

## Safety and acceptance

- Run only when `APP_ENV=local`, using MySQL database
  `blueprint_authority_platform_local` on a loopback host.
- Delegate to the existing module seeders and retain their own guards and
  conflict checks; do not add data deletion or bypass immutable records.
- The explicit command is `php artisan db:seed --class=LocalDashboardPreviewSeeder`.
- Preserve sealed Tender finance and locked Site activation; no production
  providers, email, signing, payment, or deployment effects are enabled.

## Verification state

The orchestration and regression source are implemented. The one-command path
completed locally on 2026-11-12. Its regression source and authenticated
role-by-role browser walkthrough are deferred to the coordinated bulk pass.
