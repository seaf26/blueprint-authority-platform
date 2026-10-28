# Site RFI API contracts and private detail projection

- **Task ID:** 095 — Site RFI API contracts and private detail projection.
- **Status:** Implementation and independent verification complete; owner review pending.
- **Starting revision:** `c9f33e05a4405635f0af0f868f64745f2fcf5cd3` on `feature/site-rfi-answer-inspection-link`.
- **Owned files:** `contracts/openapi/phases/site.yaml`, `contracts/openapi/v1.yaml`, `contracts/fixtures/api-route-openapi-unresolved.fixture.json`, `contracts/package.json`, `contracts/scripts/validate-site-rfi-openapi.test.mjs`, the Site RFI detail service and focused API test, and this task's records.
- **Required sources:** approved Site RFI behavior in `specs/071-site-rfis/spec.md`; live route and controller validators; existing feature tests; private Controlled Evidence ownership rules.
- **Scope:** Document the existing RFI submit, read, and question-attachment API paths. Keep Laravel workflow behavior unchanged. Ensure the RFI detail response returns only validated exact FileVersion IDs and filenames, not object-store locator/checksum/ownership metadata.
- **Out of scope:** New RFI states, notifications, assignment/answer authority, drawing rules, or provider behavior. Do not alter accepted evidence pins or unrelated API routes.
- **Checks:** focused Site RFI feature test on a disposable DBngin MySQL database; Node OpenAPI contract test; route coverage validator; aggregate contract tests and validator; Redocly lint; `git diff --check`.
- **Review:** independent verification is required. Local checks do not constitute Seaf's acceptance or story completion. No push, merge or deployment.
