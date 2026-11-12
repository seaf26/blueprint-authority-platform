# Local Site preview role seeding

## Purpose

Make the existing guarded Site team preview seeder provision the full synthetic
Site workflow before creating the Contractor roster grant and roster. The login
shortcut and grant must resolve to the same synthetic Contractor identity.

## Scope

- Seed the local preview Contract first, then the Site acceptance accounts and
  their protected synthetic workflow, then the team-change grant, then the
  awarded-team roster.
- Bind the team-change grant to the exact active Contractor account used by the
  shared preview login (`preview.contractor@example.test`) and the awarded
  Contractor company.
- Keep the seeder guarded to local synthetic data and preserve existing
  fail-closed conflict checks.

## Acceptance

- A fresh local Site preview seed creates the Site role accounts before the
  roster grant is evaluated.
- The roster grant targets the same Contractor login/account used in the Site
  dashboard and matches the expected company and account label.
- A rerun remains idempotent and refuses conflicting account or grant records.
- No Site activation, payment queue, or real external effect is created.

## Verification state

Regression source was added but not run. Local Design and Site preview seeders
completed on 2026-11-12, and all fifteen roles currently listed on the local
preview login page have synthetic login identities in the local database.
Authenticated browser acceptance, permission/lifecycle tests, and the bulk
verification pass remain pending.
