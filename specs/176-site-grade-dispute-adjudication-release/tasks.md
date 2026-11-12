# E-06 adjudication and dependent release tasks

- [x] Record the task brief and current authority gates before implementation.
- [x] Add append-only RE review, Contractor escalation, Owner CEO final-decision, and release actions with exact source/version links, audit/outbox transaction, idempotency, and in-app RE notice.
- [x] Add authorized history reads; preserve earlier decisions and original C/D GradeDecision.
- [x] Fail closed for dependent inspection claim/grade until an exact-version release tied to a final decision exists.
- [x] Synchronize Site OpenAPI, aggregate OpenAPI and committed route inventory.
- [x] Add focused synthetic MySQL regression paths for permitted/denied scopes, source versions, evidence, idempotency, outcome linkage and release gating.
- [ ] Run the focused MySQL regressions serially against `blueprint_authority_completion_test` as part of the coordinated final code-batch verification.
- [ ] Request a fresh separate verifier; incorporate only confirmed findings and rerun affected checks.
- [x] Add EN/AR RE review, Contractor escalation, Owner final-decision and exact dependent-release forms, localized action history and notice presentation through authenticated BFF routes.
- [ ] Run the later bulk suite and obtain owner acceptance. E-06 is not Done.
