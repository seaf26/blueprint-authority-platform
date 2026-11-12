# Task 044 — Design transmittal draft and issue

- **Task:** Implement the first Design transmittal workflow slice: prepare a draft with a cover-letter FileVersion and exact revision set, then issue it under the approved Document Controller authority.
- **Current revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` with substantial preserved, uncommitted work.
- **Branch:** `feature/dashboard-login-action-gates`.
- **Requirements:** Approved DES-01; D-02/D-03 dependencies; BA-D04 AC01, AC02 and AC04; existing `design.transmittal.issue` API contract and `BA-TR` fixture numbering.
- **Confirmed behavior:** Numbered nonempty issue; server-derived sender/recipient/time; immutable exact included revisions; no issue number or events on rejection. Issued transmittal rows are protected from later update or deletion; separate Owner receipt records do not mutate issued content. Owner company is read from the project record.
- **Out of scope:** Owner receipt/reviewer assignment and review-clock start (SLA duration/calendar unresolved); actual notification delivery (Communications runtime not yet integrated); CAD viewing; other review/sign-off/freeze actions.
- **Owned files:** Design API migration/model/repository/service/controller/routes, relevant Controlled Evidence upload extension only if required for an exact transmittal-owned cover-letter version, OpenAPI/schema/fixture updates, focused API tests, this task's evidence.
- **Checks:** Focused feature tests first; then API suite, Pint, PHPStan, migration smoke test, OpenAPI lint, contract validation, `git diff --check`.
- **Next dependency:** BA-D05 Owner receipt and assignment; its review SLA must be selected before a due clock is started.
- **Checkpoint:** Locally implemented and verified; awaiting owner review. No commit, push, merge, or deployment.
- **Ruling:** The approved fixture binds the cover-letter FileVersion to the transmittal business version, while the current Controlled Evidence upload only supports drawing-revision ownership. Add a transmittal-draft upload path through the Controlled Evidence module before issue; do not accept a revision-owned file as the cover letter. Cost if wrong: incompatible provenance or a transmittal issued with evidence that can be reassigned or misrepresented.
