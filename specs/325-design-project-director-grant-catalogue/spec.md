# Design Project Director grant catalogue alignment

## Context

Design workflow contracts and services identify the project Design authority as `consultant-project-director`. The current scoped grant catalogue contains `design-project-director` for project and Tender use but omits the Design workflow role, and its appointment predicate recognizes only roles beginning with `design-`. This prevents the Design dependency actor role from being issued through the current scoped-grant path, even though Design operations require that exact role and an active Design appointment.

## Change

- Add `consultant-project-director` as a Consultant project role in the current scoped grant catalogue.
- Require an active Design appointment for the role.
- Add the role to the source-derived access-delegation fixture and validator as a project-only Consultant role. The current catalogue now contains 27 roles; the historical PL-01.4C verification record remains a snapshot of the former 26-role baseline.
- Add a unit regression for company function, allowed scope, and appointment requirement.
- Add a synthetic local Design Project Director account with only `design.dependency.record`, `design.dependency.close`, and `design.workspace.read`; expose it only through the existing gated local preview login.

## Boundaries

- Do not grant the role to real or existing accounts, broaden its scope to Tender, or issue grants outside the synthetic local preview seeder.
- API actions still recheck project scope, current role, phase, both disciplines, and Design appointment at execution time.
- No dependency record, closure, source-record link, SLA, freeze effect, or other business outcome is seeded.
- Preserve the accepted 26-role PL-01 evidence snapshot. The additive 27-role fixture is current source coverage, not a refresh of that historical evidence.

## Acceptance

- The scoped grant catalogue accepts `consultant-project-director` only for Consultant project scope and identifies it as requiring a current Design appointment.
- Access-delegation validation accepts the source-derived 27-role fixture and rejects a role with the wrong company function or context.
- The local synthetic Project Director login works only under the existing preview gates and has exactly the three documented Design permissions.
- The account can open the dependency creation UI, while all endpoint authorization and current appointment checks remain server-side.
- No real identity, existing grant, or persisted Design workflow record is modified by the preview seed.

## Deferred verification

Do not run tests, the access-delegation validator, formatting, static analysis, builds, or browser checks during the coding batch. Include role issuance, appointment requirements, eligible-account filtering, preview login, and the scoped dependency lifecycle in the coordinated bulk pass.
