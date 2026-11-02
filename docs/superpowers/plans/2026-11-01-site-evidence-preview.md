# Site evidence preview

## Task brief

- **Task ID:** SITE-EVIDENCE-PREVIEW-01
- **Goal:** Let authorized project users preview supported Site photos and PDFs on the record page, using the existing private evidence routes.
- **Owned files:** reusable dashboard evidence-preview component and pure format detector; inspection/NCR evidence UI integration; English/Arabic locale copy; focused web tests and this plan/spec verification note.
- **Required contracts:** Existing Site read projections and protected evidence download routes; current session/BFF behavior; dashboard localization and RTL rules.
- **Rules:** Do not create public/signed links or change evidence authorization. Fetch through same-origin protected routes with `no-store`; accept only actual PDF/JPEG/PNG/WebP signatures; enforce a preview size limit; reject unsupported bytes and retain the protected open/download link. Revoke object URLs on close, record change, and unmount. No storage metadata is exposed.
- **Checks:** Focused format and route/UI tests (tests first), changed-file Biome, web typecheck and production build, `git diff --check`.
- **Base revision:** `9b7c395a6bddddd0eaab61c228e5f9ed79fb5b65`.
- **Next dependency:** Seaf reviews the exact verified UI; broader Site acceptance remains open.

## Execution

- [x] Add failing tests for supported/unsupported signatures, response headers, and preview wiring.
- [x] Implement the reusable preview and connect existing authorized inspection/NCR evidence routes.
- [x] Verify checks and record exact outcomes.
- [x] Run independent review for protected-route use, file sniffing, object URL cleanup, and RTL/accessibility.

## Verification checkpoint (2026-11-01; local, owner review pending)

- Focused tests: `node --test scripts/site-evidence-preview.test.mjs` — 4 passed.
- Changed-file lint: `npx biome check` on the seven changed/new implementation and test files — passed.
- Typecheck: `npm run typecheck` — passed.
- Production build: `npm run build` — passed.
- Whitespace: `git diff --check` — passed.
- A fresh independent verification worker reviewed the protected same-origin routes, response headers, 20 MiB bound, format sniffing and object URL cleanup; no confirmed defect was found and no fix was needed.
- No authenticated runtime walkthrough was performed. Owner review and broader Site acceptance remain open.
