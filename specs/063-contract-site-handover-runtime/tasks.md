# Tasks

## BA-M11 AC04 checkpoint — 2026-10-26

- Brief: Resident Engineer corrections create a new immutable handover version; current Site access relocks and every designated party must sign the new exact version.
- Owned web files: revision BFF route verification, handover panel, revision payload validation, and focused web tests.
- Required contract: `contracts/openapi/phases/contracts-phase.yaml` `reviseContractSiteHandover`; API and MySQL remain authoritative.
- Current baseline: handover v1 and contract record/business versions are supplied by the scoped read projection; next dependency is accepted-LOA activation and formal owner review.
- Checkpoint: `node --test scripts/contract-handover-revision.test.mjs scripts/dashboard-data.test.mjs` passed (61 tests); `npx biome check …` and `npm run typecheck` passed; `npm run test:foundation` passed (71 tests); `npm run build` passed; `git diff --check` passed.
- Follow-on AC01 dashboard creation evidence is recorded in `specs/069-contract-handover-creation/tasks.md`; it adds no activation or signature behavior and keeps attachments available only before the first existing sign-off.
- **Coding checkpoint — 2026-11-09:** Attachment persistence now forwards the exact Controlled Evidence FileVersion reference into the same transactional handover outbox event (and audit metadata), so downstream consumers retain the exact contract, handover identity/version, and private-file provenance without creating a public URL or legal signature effect. Focused regression source asserts that tuple. No checks have been run in this coding wave.

- [x] Add immutable handover revision, party signature, command, and audit storage.
- [x] Require an active contract and current scoped Resident Engineer authority to create the handover record.
- [x] Require three distinct designated parties and current role grants for signoff.
- [x] Unlock Site only after all three parties sign the current version; allow programme to remain pending.
- [x] Add idempotent commands and transactional outbox events.
- [x] Add scoped contract-list and exact handover-status API reads; fail closed for unauthorized contracts.
- [x] Display permitted contract and Site-lock summaries on the project overview.
- [x] Add API and BFF projection tests and run full API / web foundation checks.
- [x] Add immutable attachment evidence refs and contract-scoped controlled upload binding.
- [x] Add handover revision/change workflow so corrections create a new version while preserving prior signatures/history.
- [ ] Implement accepted-LOA to contract signing and active-contract lifecycle before claiming handover is end-to-end.
- [x] Implement detailed dashboard handover create/sign workflow.
- [ ] Validate electronic signature method with Egyptian legal requirements.
- [ ] Verify all BA-M11/BA-M12 acceptance criteria and gate G3; only then mark complete.
