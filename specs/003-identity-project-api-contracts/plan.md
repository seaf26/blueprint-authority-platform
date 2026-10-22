# Plan

1. Retain OpenAPI 3.1 and the health route; add closed current-user/project operations, reusable safe errors, bearer security, and relative canonical primitive references.
2. Add source-linked synthetic HTTP fixture and schema without duplicating public response schemas.
3. Pin Node-22-compatible Redocly, lint/bundle the document, and validate every fixture example with Ajv 2020.
4. Derive project visibility from accepted synthetic facts independently of labels, then test negative disclosure, tuple, state, pagination, and authority-input regressions.

No production behavior, server, or UI is included.
