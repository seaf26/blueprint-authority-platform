# Design appointment runtime — task brief

- **Task:** 023 — persist Design appointment facts and make Identity’s Design authorization use them.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` (`feature/dashboard-login-action-gates`), plus the local Task 022 Projects runtime files in this review copy.
- **Owned files:** `apps/api/app/Modules/Design/**`, Design migration/provider registration, the current Identity grant time query, and focused API feature tests.
- **Contracts:** `contracts/schemas/project.schema.json` `DesignAppointmentReference`; approved DES-01; IA-01 and the existing `ConsultantAppointmentAccess` boundary.
- **Rules:** match the exact consultant company, project, authorised role, `active` status, and effective window; start is inclusive and end is exclusive. Identity continues to require its own active scoped grant. No appointment record alone grants user access.
- **Slice:** Design-owned MySQL appointment records and scoped repository lookup; bind the existing Identity interface to the Design adapter; prove the composed grant-plus-appointment decision in tests.
- **Out of scope:** appointment create/change API, Identity grant mutation, departure reassignment, execution appointments, and Design drawing commands. Their complete write/lifecycle and evidence-provider dependencies are not implemented here.
- **Checks:** focused appointment and grant-boundary tests; full API suite; Pint; PHPStan; `git diff --check`.
- **Next dependency:** exact-version Evidence runtime and its permission-checked lookup; then the first Design drawing command can be connected to `CurrentActionExecutionGuard`.
- **Review gate:** leave pending until Seaf reviews this exact result.
