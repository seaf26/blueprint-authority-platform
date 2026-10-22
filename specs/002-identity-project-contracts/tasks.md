# Tasks: Identity and project contract slice

- [x] PL-01.1 Preserve the foundation v1 grant schema and create canonical v2 identity/project/grant vocabulary.
- [x] PL-01.3 Add deterministic synthetic O1/O2, C1, Contractor A/B, P1/P2, K1/K2 access fixtures and source-linked scenarios.
- [x] PL-01.4A/PL-01.4C Encode explicit scope tuple, cross-company, appointment, privilege and duty-denial fixture boundaries.
- [x] Add dual-suite Ajv/reference validation and focused negative regression cases.
- [x] Worker checkpoint (2026-10-23): base `020840510df47c5e7d1f18cf0f50228c2b2ed799`; owned files are `contracts/schemas/{foundation-scope-grant-v1,scope-grant,identity,project,identity-project-fixture}.schema.json`, `contracts/fixtures/identity-project-access.fixture.json`, `contracts/scripts/validate-contracts.{mjs,test.mjs}`, `contracts/README.md`, and this spec folder. The verifier found these changes uncommitted on that base, despite the handoff naming `cde337b`.
- [x] Worker evidence (2026-10-23): `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` passed 12 tests; `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` passed both suites; `git diff --check` passed.
- [x] Independent verifier: reproduced the baseline, ran intended-red regressions, corrected read-assertion and fixture gaps, and reran focused checks. See `verification.md` for scope and limits.
- [ ] Seaf review: accept or request revision of the exact verified artifact. These checkboxes do not mark PL-01, any source story, or G0 complete.

## Material interpretations and gaps

- Canonical field/type names are engineering conventions for exact-artifact review, not claims of separately approved product naming.
- `Session.opaqueReference` intentionally is not a JWT claim, token, refresh credential or lifetime contract.
- The validator checks fixture contract consistency and derives only its fixed read examples. Mutation examples document desired behavior; no example proves runtime enforcement in MySQL, JWT middleware, repositories or UI.
- An explicit own-recommendation award approval duty-denial scenario is source-backed by BA-C02 AC6/BA-C03 AC5 and BA-T15. No duty restriction is invented for ordinary project reads.
- Design/Execution appointment and tender/contract records are fixture facts/reference DTOs owned by their respective modules, not duplicate authoritative models.
