# PL-02 — Recheck Design appointment freshness in permitted-project lists

## Purpose

An active scoped grant must not keep a Design project visible after the current Design appointment expires or is revoked. A cached list is a presentation optimization; current appointment authority remains the source of access.

## Sources of truth

- Notion PL-02 Done criterion: one-company customer identity, multiple scoped grants, separate Design and Execution appointments, no inherited Platform Operator access, and effective revocation.
- Existing Design appointment and permitted-project contracts in `contracts/openapi/phases/design.yaml` and the accepted identity/project fixtures.
- Existing `PermittedProjectAccess` policy and Design appointment repository behavior.
- PL-14 cache acceptance is related, but this bounded change protects PL-02's current appointment access rule; no new cache product behavior is introduced.

## Scope

Correct the permitted-project listing when its cached projection contains a project whose only valid route to the requesting consultant company is a Design appointment that has since been revoked or expired. Keep the current account, company, project, grant, appointment and role boundaries.

The same active grant remains in place throughout the denial scenario. The list must re-evaluate the current Design appointment before returning a cached project entry. An Execution appointment for the company must not substitute for a Design appointment.

Do not change project detail policies, appointment business rules, plan/subscription behavior, API/OpenAPI, schema, fixture shapes, accepted evidence pins, or cache TTL policy. Do not add inherited access for Platform Operators.

## Current implementation observed

- `ListPermittedProjects` can return a cached project list before evaluating `PermittedProjectAccess`.
- The current cache key includes grant facts and request selectors but does not include current Design appointment state or validity.
- `PermittedProjectAccess` checks the current Design appointment after a cache miss.
- Cache-hit freshness belongs in `ListPermittedProjects`; `PermittedProjectListProjectionCache` remains a disposable projection store. If a Design-scoped cached item fails its current policy recheck, the list must bypass that projection and follow the ordinary miss path, which preserves the established `200` empty-list denial shape.
- The Design reader uses half-open authority: `effective_from <= now < effective_until` with `status = active` and a matching authorised role.
- Grant revocation already invalidates/rechecks the relevant project-list projection; this slice addresses appointment revocation and time expiry while the grant itself remains active.

## Synthetic data

Use only test-created Company, CustomerAccount/login identity, Project, one active company-scoped Design grant, and one Design appointment scoped to that company/project/role. Reuse the existing synthetic helpers in `apps/api/tests/Feature/IdentityAccess/PermittedProjectListTest.php` and the appointment definitions in `DesignAppointmentAccessTest.php`.

Prime the permitted-project list cache while the Design appointment is active. Then, with the grant unchanged, separately test (a) the existing fixture's non-active `ended` appointment state and (b) advancing the test clock beyond the appointment's `effective_until`. Query the identical list scope after each change.

The implemented Execution boundary regression uses the accepted `ExecutionAppointmentLookupTest.php` row shape: a current `active` appointment for the same consultant company and project, tied to a valid `Active` contract. It primes the Design-filtered list, changes only the Design appointment to the existing non-active `ended` state, and proves the identical list remains empty while the Execution appointment and Design grant remain active. No new test file is required.

## Acceptance principal and credentials

- No browser login or password is required for this API regression. The feature test authenticates through Laravel Passport's `Passport::actingAs(...)`; it does not use a real or local-preview credential.
- The mapped synthetic Design consultant's customer-account ID is `60000000-0000-0000-0000-000000000010` and company ID is `50000000-0000-0000-0000-000000000010`. The cached project, Design grant, Design appointment, and paired Execution appointment use deterministic test-only IDs in `PermittedProjectListTest.php`.
- Source of test data and fixture helpers: `apps/api/tests/Feature/IdentityAccess/PermittedProjectListTest.php`, plus the appointment row contract in `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`. Rows are created inside the isolated feature-test database and removed by `RefreshDatabase`; no account is seeded into the developer's persistent local database.
- Browser acceptance credentials: not applicable to this backend-only slice. If a later task adds browser acceptance, its spec must point to the local-only seeder and explain how to obtain its configured password without storing that password in the spec.

## Acceptance criteria

1. An active Design grant plus a current matching Design appointment allows the project to appear in the permitted-project list.
2. After the cached list is primed, changing only the Design appointment to the existing non-active `ended` state makes the project absent on the next identical list request while the grant remains active.
3. After the cached list is primed, advancing server time to or beyond the appointment's exclusive `effective_until` makes the project absent on the next identical request while the grant remains active.
4. An active current Execution appointment for the same company/project does not satisfy or extend the Design appointment requirement after the Design appointment enters the existing non-active `ended` state; this cache-primed regression is implemented.
5. The fix does not widen company, project, role, action, discipline, phase, grant, or Platform Operator access.
6. The list API response shape and accepted contract/fixture/evidence pins remain unchanged.

## Dependencies

- PL-00 identity/project foundation.
- PL-01 scoped identity and appointment contracts.
- Existing `PermittedProjectAccess` and Design appointment policies.
- No new business decision is required: appointments already have explicit current-state and half-open effective-time semantics.

## Intended files

- `specs/115-pl02-design-appointment-cache-freshness/spec.md`
- `specs/115-pl02-design-appointment-cache-freshness/plan.md`
- `specs/115-pl02-design-appointment-cache-freshness/tasks.md`
- `apps/api/app/Modules/IdentityAccess/Services/ListPermittedProjects.php`
- `apps/api/tests/Feature/IdentityAccess/PermittedProjectListTest.php`

## Deferred verification

- Run the permitted-project list and appointment access feature tests together, serially against the isolated MySQL test database.
- Run the relevant IdentityAccess and Design feature groups and full API suite after the coding phase.
- Run Pint, PHPStan and `git diff --check` during bulk verification.
- Confirm the cache-hit cases are exercised after priming the cache, including the implemented current-Execution-appointment boundary, and compare the grant row before/after to prove the denial is caused by appointment state/time.

No tests or checks are run during the coding phase. PL-02 remains in Review until its complete company, grant, appointment, revocation and subscription acceptance criteria are verified and reviewed.
