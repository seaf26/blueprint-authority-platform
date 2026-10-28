# Projects runtime foundation — task brief

- **Task:** 022 — replace the deny-only project reference with a real Projects-owned MySQL read source.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` (`feature/dashboard-login-action-gates`).
- **Owned files:** `apps/api/app/Modules/Projects/**`, the Projects migration/provider registration, and focused API feature tests. Existing uncommitted web login work is outside this task.
- **Contracts:** `contracts/schemas/project.schema.json`; permitted-project API in `specs/003-identity-project-api-contracts/spec.md`; PRJ-01 and IA-01 approved architecture.
- **Slice:** persist the Project reference fields needed by the API (ID, label, Owner company, creator, status as an opaque source value, record/business/settings versions and settings); bind the existing Identity-owned read interface to a Projects repository adapter. Preserve current Identity checks and hide absent/inaccessible project IDs with the same 404.
- **Out of scope:** project creation, lifecycle/status transitions, settings defaults/validation, project list pagination, phase workflow commands, and appointment/evidence adapters. Their rules or runtime dependencies are not yet available in this repository.
- **Checks:** focused API feature tests; full API suite; Pint; PHPStan; contract validator; `git diff --check`.
- **Next dependency:** once this read source passes, implement the approved Design appointment and exact-evidence runtime interfaces; then connect the first Design command to `CurrentActionExecutionGuard`.
- **Review gate:** do not mark Done; Seaf reviews this exact result first.
