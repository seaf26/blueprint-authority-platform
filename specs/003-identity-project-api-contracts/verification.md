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

BA-C01 maps to closed current-user identity, one company, and the platform-principal `403`; BA-C02 to minimal project references and parent checks; BA-C03 and DEC-24 to the single complete current `project.read` grant predicate, context restrictions, appointment fact, and post-revocation recheck; BA-C08 to closed disclosure and safe `400`/`401`/`403`/`404`/`503`; BA-C09 to record versions, correlation ID, `data_as_of`, and source version. This covers only the read API contract slice, not whole criteria or full PL-01.

The synthetic hash cursor is an example encoding, not a production signing or storage choice. These checks establish document/example coherence only. Real lifecycle-to-record-state mapping, JWT implementation, SQL policies, revocation races, source availability behavior, appointments/departures, Redis/concurrency, audit-outbox/G0, live endpoints, frontend wiring, and owner acceptance remain open. No push, merge, staging or production deployment, provider activation, or API server occurred.
