# Task 043 — Verification

**Status:** locally implemented and verified; owner review pending. No commit, push, merge, or deployment was made.

## Change

The Design revision history page now offers an upload control for revisions waiting for evidence. It submits through a same-origin route that checks the request origin and CSRF token. The server retrieves the current session and sends separate multipart upload and exact-version attachment calls to the API. Access and assignment rules remain enforced by the API.

Browser code never receives access or refresh tokens. A successful message is shown only after the API confirms the FileVersion is attached to the expected revision. If upload succeeds but attachment does not, the page retains the exact FileVersion ID and offers an idempotent attachment retry. The page still does not open or download evidence.

Added the direct `server-only` dependency at the exact published version used by the server boundary.

## Evidence

- Red/green: the new dashboard data tests initially failed because `submitDesignRevisionEvidence` was not exported. After implementation, tests for upload-then-attach ordering, credential/private-field exclusion, partial failure, and exact attachment retry passed.
- Web foundation tests: `npm run test:foundation` — 24 tests passed. Additional focused auth, BFF, dashboard-data, access, and login behavior tests — 36 tests passed.
- Repository web lint: `npm run lint` — passed (605 informational Tailwind class-order diagnostics and one warning; no errors).
- TypeScript: `npm run typecheck` — passed; Next route types generated successfully.
- Production build: `npm run build` — passed. It includes `/api/design/projects/[projectId]/drawings/[drawingId]/revisions/[revisionId]/evidence` and the Design revision page.
- Contract validation: from `contracts/`, `npm run validate` — passed for foundation, API, every phase, and the all-five integration fixture.
- Route smoke checks against the local Next server: invalid origin/CSRF returned 403; trusted localhost origin with a matching CSRF token but no session returned 401. The login page returned HTTP 200.
- `git diff --check` — passed.
- To clear three repository-wide `noCommonJs` lint errors, the small `action-permissions` and `bff-core` modules and their test imports were converted to ESM; their behavior tests passed as part of the checks above.

## Limits and next work

- Authenticated browser-to-API upload was not exercised: no signed-in account was available, and no sample user or credentials were invented. The route's unauthenticated and CSRF gates were smoke-tested locally.
- This operation is not a single cross-service transaction: if upload commits and attachment is denied or unavailable, the FileVersion remains stored and the UI offers attachment retry.
- No private file view/download, Autodesk viewer, storage provider, format/size policy, retention behavior, or production configuration was added.
- The Design flow still lacks subsequent reviewer issue/closure, technical sign-off, CEO approval, and freeze actions. Tender and the other phases remain unimplemented.
