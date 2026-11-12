# Tender opening workspace localization

## Task identity

- **ID:** TENDER-OPENING-WORKSPACE-I18N-01; contributes to W-05 dashboard acceptance and does not complete T-05.
- **Status:** In progress; implementation is not verified or owner accepted.
- **Purpose:** Localize the existing Tender opening workspace and its committee/schedule/check-in interactions in English and Arabic.
- **Boundary:** Presentation-only workflow behavior. Existing scoped opening list/workspace reads may carry their already-resolved `project_id` so the web tier can retrieve project settings through the permitted-project projection. Keep opening configuration, attendance, authorization, idempotency, and readiness behavior. Financial envelopes remain sealed; no official opening, price/file display, minutes issuance/signature, comparison, or recommendation is added.
- **Checkout:** `feature/blueprint-completion`, shared worktree with extensive pre-existing changes. Preserve unrelated paths and `tmp/`; edit only this task's owned files.
- **Verification policy:** Add source regression coverage but do not run tests, lint, typecheck, build, browser walkthrough, diff checks, or validators during the coding phase. Run them in the later bulk-verification pass.

## Current implementation and gap

The Owner opening list at `apps/web/src/app/(main)/dashboard/tenders/openings/page.tsx` and the Tender-specific workspace, committee configuration form, and attendance check-in use English/Arabic dictionaries and RTL behavior. Project-specific locale/timezone comes from existing project regional settings through the authenticated permitted-project projection, with account locale/UTC fallback. The API's current workspace explicitly denies official opening while financial-envelope protection remains unvalidated. Existing server authority and API readiness checks remain authoritative.

## Exact acceptance criteria

1. Every user-facing label, instruction, status, blocker, empty/denied/unavailable message, validation error, pending/success/conflict/API/network outcome in the Tender-specific opening page, committee configuration, and check-in action is localized in `dashboardMessages.en` and `.ar`.
2. Opening rows and the workspace use each Tender project's configured locale/timezone, with account locale/UTC fallback. The workspace sets matching `lang` and `dir`, localizes page metadata, and formats schedule/check-in timestamps using explicit `en-GB` or `ar-EG` date/time settings. Numeric attendance counts use locale-aware formatting; account/tender IDs remain LTR/bidi-safe.
3. Known role and blocker enum values receive localized display labels. Unknown server values remain readable through a humanized fallback. Do not alter server enum strings, API requests, routes, or permission-derived action visibility.
4. The configuration form and check-in component receive localized copy from their Server Component. Preserve their exact endpoint paths, methods, headers, payload fields, command IDs/fingerprint behavior, CSRF checks, version checks, error semantics, and refresh behavior.
5. The page continues to state clearly that financial material is not shown and official opening remains unavailable until protection/signature prerequisites are validated. No bid amount, file, ciphertext, financial reference, opening command, minutes/signature record, or recommendation becomes visible or actionable.
6. Add a source regression covering both locales, RTL attributes, explicit locale date/number formatting, known blocker/role labels, fallback behavior, and unchanged action request security. Do not execute it in the coding phase.
7. The only API/contract field allowed is scoped `project_id` on opening list/workspace reads, derived from the already-authorized Tender package and validated in the web parser. No database, authorization, seed, login, or opening workflow behavior changes are made. The task stays In progress/unverified until later bulk checks and authenticated EN/AR review pass and the exact result is accepted.

## Dependencies, data, and local login

- Existing contracts: `contracts/openapi/phases/tender.yaml` opening list/configuration/workspace/attendance operations; project regional settings contract; `contracts/fixtures/tender.fixture.json` opening and minutes examples. The fixture's minutes signatures and bidder amounts are not authorization to create real signatures or expose/open prices.
- Current blockers: `financial-envelope-protection-unvalidated` is deliberately fail-closed. The phase contract also requires actual attendees to sign one minutes version before recommendation; this UI task does not implement that requirement.
- Synthetic API records: `apps/api/tests/Feature/Tender/TenderOpeningConfigurationTest.php` creates a published synthetic Tender, Owner Procurement Manager, appointed Committee Chair/member, grants, schedule, and attendance. It is transient test data, not a persistent browser seed.
- Existing local preview credential gate is `LOCAL_PREVIEW_LOGIN_ENABLED` plus the private `LOCAL_PREVIEW_LOGIN_PASSWORD` in ignored `apps/web/.env.local`; never read, print, copy, or commit the password. Current preview accounts/seeds do not establish reusable Tender committee login identities or a prepared published opening with assigned committee attendance. The authenticated browser walkthrough must therefore wait for a separately scoped synthetic Tender-opening preview fixture; do not grant authority to an unrelated account as part of this UI-only task.
- Do not use live Tender records. Do not alter the user’s local database or seeders in this batch.

## Owned files

- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/opening/page.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/opening/tender-opening-configuration.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/opening/tender-opening-actions.tsx`
- `apps/api/app/Modules/Tender/Services/ListMyTenderOpenings.php`
- `apps/api/app/Modules/Tender/Services/ReadTenderOpeningWorkspace.php`
- `apps/api/tests/Feature/Tender/TenderOpeningConfigurationTest.php`
- `contracts/openapi/phases/tender.yaml`
- `apps/web/src/server/auth/dashboard-data.mjs` and `.d.mts`
- `apps/web/src/app/(main)/dashboard/tenders/openings/page.tsx`
- New `apps/web/scripts/tender-opening-localization.test.mjs`
- `apps/web/scripts/dashboard-data.test.mjs`
- `apps/web/scripts/tender-project-region-localization.test.mjs`
- This spec/checklist and `specs/006-tender-contracts/verification.md` checkpoint only.

## Deferred bulk verification

Run the focused regression and applicable web foundation, Biome, typecheck, and production build checks in the bulk pass. Review current API route and request shapes against the existing Tender controller/OpenAPI. Then, if a dedicated synthetic committee fixture and gated login are available, walk English and Arabic configured, empty, denied, invalid, and attendance states. Confirm sealed financial protection remains visible as a blocker and there are no bid files/amounts or official minutes/signature controls. Keep T-05 and W-05 open pending their full criteria and Owner acceptance.
