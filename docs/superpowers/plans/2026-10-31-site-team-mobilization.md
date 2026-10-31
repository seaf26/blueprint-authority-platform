# Site team mobilization workspace

- Task ID: site-team-mobilization-ui
- Goal: make the existing contract-scoped post-award team-change workflow usable in English and Arabic, and let assigned Consultant reviewers preview PDF CVs in-page.
- Owned files: Site contract team page/workspace, dashboard locale dictionary, focused web regression test, and web test script registration. No API schema, table, permission, tender, or award changes.
- Required contracts: `contracts/openapi/phases/site.yaml` team-change/CV/review/commencement operations; `contracts/schemas/site-contracts.schema.json`; `site.team.change.request`, `site.team.change.review`, `site.team.member.commence`; current Site team authorization and exact CV-version checks.
- Safety constraints: preserve authenticated BFF delivery, private/no-store responses, scoped reviewer CV access, and server enforcement that commencement requires approval for the exact person/team/CV version. Synthetic/local development only; no mail, signature, deployment, or real commencement action.
- Current revision: `244057a6ae0a508f2366124d3d507edb7e408e40` on `feature/tender-contractor-flow`.
- Checks: focused web regression test (red then green), complete configured web foundation tests, typecheck, Biome check, production build; API Site team tests as regression evidence.
- Known dependency: replacing a baseline execution-team member requires a verified awarded-contract roster source. The current Contract snapshot publishes no roster; do not accept a free-form replacement target.
- Implemented: the existing contract team page now takes its language from `ba_locale`, exposes English/Arabic copy, sets page and CV dialog direction, localizes request/review states, and shows the exact-version commencement gate. Assigned Consultants can preview authenticated PDF CVs in a dialog; non-PDF/oversize content gets a secure download fallback. Existing API authorization, private/no-store download, audit, and exact approval-before-commencement behavior are unchanged.
- Checks completed: `node --test scripts/site-team-workspace.test.mjs` (3 passed); `npm run test:foundation` (147 passed); `npx biome check ...` for the six changed web files (clean); `npm run typecheck` (passed); `npm run build` (passed; Site team route included); `php artisan test --compact tests/Feature/Site/SiteTeamApprovalTest.php` (8 passed, 92 assertions); `git diff --check` (clean).
- Remaining dependency: replacement requests and the full baseline roster view still need a verified awarded-contract team roster published through a Contracts/Tender boundary. Keep that unavailable in the UI until this source exists.
- Status: implementation verified; pushed for Seaf's review. Do not mark Done until Seaf reviews the exact result.
