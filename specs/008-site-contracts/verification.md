# Verification and integration handoff

## Contract coverage

| Source / gate | Proposed contract evidence | Implementation gate |
| --- | --- | --- |
| BA-E01–E02; G3 | `InspectionRequest`, supplied `contract`/`handover`/drawing facts and `SITE-IR-SUBMIT`; denied handover, wrong-contract, drawing, grant and assignment tests | E-01; live work waits for M-05/M-02 |
| BA-E03–E05; G4 | immutable A/B grade commands, exact v2 event binding, accepted-quantity ref and B warning | E-02; F-01 consumes reference once |
| BA-E06–E07/E17 | C correction reference/no auto-NCR; D linked NCR/no payable quantity; exact retry result | E-03 |
| BA-E08–E10 | source links and explicit closure/no-payable constraint; immutable deadline/response/breach facts are reserved for Penalties | E-01, E-04 and P-02 integration |
| BA-E11–E13 | deliberately excluded from acceptance transition semantics; preserve only formal evidence in a later module slice | E-05 |
| BA-E14–E15 | linked-dispute boundary and fail-closed dependent assignment/grading fixture | E-06 |

## Cross-phase handoff

Consumes Contract module exact active-contract, signed same-version handover and field-eligible drawing references; does not own them. Payments may consume only `accepted-quantity` operative references from A/B decisions. Penalties may consume immutable deadline, response and breach source facts when its closed alternative is designed. This slice emits only `workflow.transition.committed` under event-envelope v2, specialised as `site-contract` producer with source, transition and evidence bindings; it creates no new shared event type or payload field.

**Integrator interface:** `validateSiteContracts({ overrideFixture?: object })` from `contracts/scripts/validate-site.mjs`; CLI: `node contracts/scripts/validate-site.mjs` from repository root. Register schemas and phase OpenAPI centrally after conflict review; this worker intentionally did not touch aggregate registration.

## Limits

Wire names, OpenAPI paths and synthetic fixtures are proposed engineering contracts. Confirmed business decisions are the source criteria named above. SLA duration values remain supplied configuration. The source does not decide post-submission blocked/superseded drawings, RE disputed-grade result, B-condition closure authority, assignment/release authority, canonical quantity/correction-chain identity or reservations; no default is inferred. This is a candidate pending fresh verification and Seaf review.

## Commands and results

Focused red run observed before implementation: `node --test scripts/validate-site.test.mjs` failed because `validate-site.mjs` did not yet exist.

Fresh checks on the candidate worktree:

- `node scripts/validate-site.mjs` — pass (1 synthetic fixture; 9 transitions; 5 committed events).
- `node --test scripts/validate-site.test.mjs` — 9/9 pass.
- `node --test scripts/*.test.mjs` — 86/86 pass: the existing 64-test master suite plus this 9-test suite and the separately invoked 13-test workflow suite.
- `npm run validate` — pass for inherited foundation, identity-project, API and workflow fixtures.
- `node ./node_modules/@redocly/cli/bin/cli.js lint openapi/phases/site.yaml` and `bundle ... --output /tmp/site-openapi-bundle.yaml` — pass.
- `git diff --check` — pass.

The supplied runtime is Node 20.20.2, although the contract package specifies Node 22+. Redocly emitted its Node-20 end-of-life warning but completed both checks; repeat the same commands under Node 22 in fresh verification.
