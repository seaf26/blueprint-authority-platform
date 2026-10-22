# PL-01 current-user / permitted-project contract verification

## Artifact and scope

Independent verification on 2026-10-23 started at real repository `blueprint-authority-platform`, branch `codex/pl-01-read-api-contracts`, clean `HEAD` `d1cc0e393196d1e559aa1c0a89ff68c1ceea9823`. The commit object exists. Approved base `9fd432d57ecabb129c43eb922db588209a8872e4` is its direct ancestor (`git rev-list --left-right --count base...HEAD` returned `0 1`). `git remote -v` returned no remotes. Only the owned API contract, fixture, validator, test, README, and this Spec Kit folder were changed during verification. Canonical schemas and accepted foundation/identity-project fixtures were not edited.

The original implementation reported 39 passing tests. Verifier inspection found three untested gaps: API project derivation did not check Owner parent-company or Consultant appointment facts; the changed-access cursor example accepted an arbitrary string and list validation compared the entire visible collection without page slicing; and a `401 /me` example treated lack of a project grant as lack of authentication. These were confirmed from the concrete code and fixture, then corrected. There was no verifier pre-fix command failure; the new mutation and direct-derivation tests exercise the formerly missing guards.

## Checks on corrected artifact

Toolchain: Node `v22.23.2`, npm `10.9.8`, Ajv `8.20.0`, pinned `@redocly/cli` `2.69.0`. `npm audit --prefix contracts --json` returned zero advisories at this check. No dependency change was needed.

| Command from repository root | Result |
| --- | --- |
| `PATH="/opt/homebrew/opt/node@22/bin:$PATH" npm run lint:openapi --prefix contracts` | Pass; one inherited `getHealth` operation-4xx-response warning; zero lint errors. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | Pass: 51/51 tests, including all 33 accepted tests. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | Pass: foundation, identity/project, and API fixture suites; dereferenced OpenAPI bundle is temporary and removed. |
| `PATH="/opt/homebrew/opt/node@22/bin:$PATH" npm audit --prefix contracts --json` | Pass: 0 info, low, moderate, high, or critical advisories. |
| `git diff --check` | Pass: no whitespace errors. |

The API fixture now has 25 source-linked synthetic HTTP cases. Focused negative tests reject Owner/project mismatch, ended Consultant appointment, actor/filter/page-size cursor mismatch, revoked-page leakage, malformed/foreign cursors, duplicate or unauthorized items, wrong page counts, malformed IDs/versions/errors, caller authority selectors and `ALL_*` selectors, extra nested metadata, a mislabeled dependency outage, missing bearer security/status/media type, duplicate operation IDs, a GET body, wrong schema dialect, and a broken canonical reference through the actual Redocly bundle command. A current authenticated customer with no project grant has a successful minimal `/me` example and an empty project list. The public health operation remains unchanged.

## Source criterion trace

This criterion trace was added after code commit `4c93cba3605d0d64c05f4a5e793ad17b3dbfea7e` using the approved handoff story pages. Only `spec.md` and this report changed; the 51-test implementation was not rerun for this documentation-only amendment. Criterion wording and links are in `spec.md`; these are partial contract-evidence links, **not criterion-completion claims**. `contracts/fixtures/identity-project-access.fixture.json` and its 33 accepted tests are inherited inputs, not new runtime proof.

| Criterion and relevant portion | Exact contract / fixture / assertion | Unverified remainder |
| --- | --- | --- |
| BA-C01-AC04: one-company actor and unauthorised other-party project read | `CurrentCustomerUser.company_id` in `openapi/v1.yaml`; `API-ME-OWNER`, `API-ME-NO-PROJECT-GRANT`, `API-DETAIL-RIVAL-P2`; test “API examples reject leaked nested metadata and caller-selected authority.” | UI and other-party child records; AC01–03 account creation, duplicates and dual appointments. The prior broad BA-C01 association is limited to AC04 here. |
| BA-C02-AC02 and BA-C02-AC03: permitted/denied read action; BA-C02-AC04: read effect after revocation; BA-C02-AC05: one complete scoped tuple; BA-C02-AC07: privilege separation | `listPermittedProjects`/`getPermittedProject`; `API-LIST-OWNER-P1`, `API-DETAIL-EXPIRED-GRANT`, `API-DETAIL-REVOKED-GRANT`, `API-DETAIL-MIXED-TUPLE`, `API-ME-PLATFORM-UNSUPPORTED`; accepted `SC-BILLING-ONLY-PROJECT-READ-DENIED`; tests “project visibility deduplicates grants…” and “API cursor binds actor and context…”. | Grant save/change, UI, audited history, business actions, duty denial (AC06), and live policy/approval/record access. |
| BA-C03-AC01, BA-C03-AC02 and BA-C03-AC06: isolation/independent-current-access preconditions only | `API-DETAIL-RIVAL-P2`, `API-DETAIL-CONSULTANT-MATCH`, `API-LIST-CHANGED-ACCESS-CURSOR`; test “API pagination filters and deduplicates before slicing…”. The accepted fixture separately checks contract read isolation and Execution Consultant K1 appointment. | No bid/shop/IR/IPC record API, portfolio contractor records, company-B subscription independence, or duty/closed-bid behavior. No BA-C03 criterion is verified by this API. |
| BA-C08-AC01 and BA-C08-AC03: as-of and scoped-project-list inputs only | `RequestMetadata.data_as_of`, `API-LIST-OWNER-P1`, `API-LIST-NO-PROJECTS`; list validator checks permitted page items/count. | No portfolio status/blocker/approval/inspection/payment counts, source-record drilldown, assigned action queue or refresh. The earlier BA-C08 disclosure/error association was unsupported; no BA-C08 criterion is verified here. |
| BA-C09-AC03 and BA-C09-AC04: Design Consultant project-access precondition only | `API-DETAIL-CONSULTANT-MATCH`, `API-DETAIL-CONSULTANT-WRONG-DISCIPLINE`; tests “API project predicate checks Owner parent and Consultant appointment facts” and accepted “identity-project fixture rejects an allowed Design read after appointment ends.” | No login flow, Design workspace or discipline-record API; AC01 project creation and AC02 appointment save are absent. The earlier BA-C09 metadata association was unsupported. |
| DEC-24: one company, separately evaluated grants and privilege separation | `/me` closed DTO; `derivePermittedProjectIds`; `API-ME-PLATFORM-UNSUPPORTED`, `API-DETAIL-MIXED-TUPLE`; accepted billing-only and independent-grant scenarios. | No live enforcement or record-level separation-of-duties denial. |

This slice does not complete a source story or full PL-01.

The synthetic hash cursor is an example encoding, not a production signing or storage choice. These checks establish document/example coherence only. Real lifecycle-to-record-state mapping, JWT implementation, SQL policies, revocation races, source availability behavior, appointments/departures, Redis/concurrency, audit-outbox/G0, live endpoints, frontend wiring, and owner acceptance remain open. No push, merge, staging or production deployment, provider activation, or API server occurred.
