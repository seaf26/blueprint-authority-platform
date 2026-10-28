# Task 035 — Discipline-scoped Design reads

## Goal

Make Design reads honor the existing phase-and-discipline scope vocabulary from Identity Access, and let the dashboard carry that exact scope when listing and opening projects.

## Scope

- Compute current visible Design disciplines from active scoped grants and appointments.
- Filter Design catalog, configured-discipline register, dependency list, and drawing register to only the caller's visible disciplines. A dependency is visible only when both involved disciplines are visible.
- Keep write checks on their existing exact action, appointment, and discipline assignments.
- Let the dashboard request permitted projects with the existing `phase=Design&design_discipline=...` selectors and carry them to the project overview API read.
- Add regression tests for v3 single-discipline grants, mixed-scope responses, and BFF selector forwarding.

## Authority and boundaries

- Reuse Identity Access's current validated selector and Design v3 grant semantics; do not create new permission names or combine grants for a single action.
- Existing owner/project-wide grants retain their current access according to current policy.
- No workflow mutation, evidence upload/view, Design revision, or new construction rule is added.
- The Design drawing-list operation remains a proposed API contract addition pending owner review.

## Checks

- TDD Laravel tests for no unauthorized discipline data leakage and current appointment/grant enforcement.
- Frontend data tests for selector forwarding and pagination binding.
- Full API tests, PHPStan, Pint, contract validation, frontend tests, typecheck, build, focused Biome, and `git diff --check`.
