# Design Lead Architect read scope

## Purpose

Describe the narrow, already-supported case in which a Lead Architect can read the project's Design discipline workspace without receiving write authority.

## Authorized behavior represented by this slice

- The account is an active Consultant account with the `design-lead-architect` role.
- It has a current project-scoped grant containing `design.workspace.read` and an explicit `ALL_DISCIPLINES` restriction.
- The Consultant company has a current Design appointment that names `design-lead-architect` as an authorized role.
- The workspace catalog may return the five Design disciplines: Architectural, Structural, MEP, Low Current, and Civil.
- The read grant alone does not permit assigning discipline leads. That command continues to require `design.discipline.configure` and its existing Project Director/appointment checks.

## Boundaries

- This spec does not issue or widen grants and does not make broad reading the default for every Lead Architect.
- It does not settle who may provision the grant, any cross-company appointment policy, dependency closure authority, concept approval, or Lead Architect write rights.
- Without an explicit matching read grant and current appointment, access remains denied.
- No new API shape, role definition, database record, or write command is introduced by this slice.

## Regression source and verification state

`apps/api/tests/Feature/Design/DesignDependencyTest.php::test_lead_architect_reads_all_project_disciplines_only_under_explicit_broad_read_grant` covers the five-discipline catalog and checks that a read-only grant cannot assign a discipline lead or create audit/outbox effects. This regression source has not yet been run. Include it in coordinated API/MySQL and authorization verification; D-01 and BA-D18 remain open.
