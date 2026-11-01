# Tasks

- [x] Extend existing protected evidence previews to RFI, daily-report, and meeting-action records.
- [x] Add scoped, read-only Contractor drawing-series decision history through API, contract, BFF, and dashboard.
- [x] Add focused regression coverage and run required checks.
- [x] Obtain fresh independent verification and record exact outcomes.

## Verification checkpoint (2026-11-02; local, owner review pending)

- Focused API: from apps/api, php artisan test --filter=test_contractor_drawing_history_lists_consumed_negative_reviews_with_exact_versions_and_never_mutates — 1 test / 14 assertions passed.
- Focused Web: from apps/web, node --test scripts/site-contractor-drawing.test.mjs scripts/site-evidence-history-previews.test.mjs scripts/site-evidence-preview.test.mjs scripts/site-meeting-minutes-routes.test.mjs scripts/site-period-report.test.mjs — 18/18 passed.
- Site contract: from contracts, node --test scripts/validate-site.test.mjs scripts/lint-openapi.test.mjs — 41/41 passed; node scripts/validate-site.mjs and npm run lint:openapi passed.
- Changed-file Biome (13 Web files), changed-file Pint, and focused PHPStan (0 errors) passed. npm run typecheck, npm run build, and git diff --check passed.
- Fresh independent review confirmed server-side company/Contract/handover/discipline scoping, consumed-parent history, exact decision references, no mutation, no legal effect, use of existing protected evidence routes, and EN/AR copy. It fixed Contract-switch stale content and missing Arabic decision labels; affected checks passed again.
- Repository-wide npm run validate remains red on four PL-01 coverage-reference errors; the PL-01 manifest and validator tests are unchanged from base. Site contract validation passes.
- No authenticated browser walkthrough was performed. Seaf review remains pending; no Site story is marked Done.
