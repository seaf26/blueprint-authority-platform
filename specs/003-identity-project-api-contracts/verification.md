# Verification report

Implementation verification on 2026-10-23 used Node `v22.23.2`, npm `10.9.8`, Ajv `8.20.0`, and pinned `@redocly/cli` `2.69.0` (package metadata: Node `>=22.12.0 || >=20.19.0 <21.0.0`).

| Command | Result | Evidence |
| --- | --- | --- |
| `npm run lint:openapi --prefix contracts` | pass, one inherited health-route warning | Parses/lints the actual OAS 3.1 document and resolves its relative references. The public, parameterless health route intentionally has no 4xx response. |
| `node --test contracts/scripts/validate-contracts.test.mjs` | pass: 39 tests | Preserves the 33 accepted tests and adds API schema, disclosure, authority-input, visibility tuple, deduplication, and non-inheritance regressions. |
| `node contracts/scripts/validate-contracts.mjs` | pass | Validates foundation, identity/project, and API fixture suites; bundles OpenAPI temporarily and deletes the bundle. |
| `git diff --check` | pass | No whitespace errors. |

The API validator proves OpenAPI request/response shape and synthetic access derivation, not live JWT authentication, SQL policies, revocation races, lifecycle mapping, G0, or UI operation.

The contract checks validate schemas and synthetic examples only. They do not prove live JWT authentication, SQL policies, revocation races, state mapping, G0, or UI operation.
