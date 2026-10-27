# Verification — 2026-10-27

- **Scope:** web/BFF contract adaptation for the encrypted Tender financial envelope. No API, encryption, key, storage, opening, award, payment, or provider behavior changed.
- **Failing-first:** the new dashboard-data regressions first failed against the previous adapter: financial upload mapping, bidder draft parsing, and sealed-bid submission validation. A second route/BFF regression first failed because the session-bound submit route still accepted `financial_file_version_id`.
- **Passing focused regressions:** `cd apps/web && node --test --test-name-pattern='encrypted financial envelope|loads only the current bidder|submits a sealed bid|uploads exact private bid evidence' scripts/dashboard-data.test.mjs` — 4 passed, 0 failed.
- **Passing full web foundation:** `cd apps/web && npm run test:foundation` — 115 passed, 0 failed.
- **Type check:** `cd apps/web && npm run typecheck` — Next.js route type generation and `tsc --noEmit` passed.
- **Lint/format:** targeted Biome check on the changed dashboard adapter, declaration, BFF, route, and test files — 7 files checked, no issues.
- **Production build:** `cd apps/web && npm run build` — optimized production build and TypeScript passed; route manifest includes `/api/tenders/[tenderId]/bids/submit` and the Tender documents dashboard.
- **Retained behavior:** technical uploads still use their Controlled Evidence FileVersion ID. Financial uploads, bidder reads, and bid submission now use the Tender-created `financial_envelope_id`; no financial bytes, key, ciphertext, or storage locator enter the browser contract. Official opening remains disabled as required.
- **Not proven:** live end-to-end browser-to-MySQL run for this UI slice and owner acceptance. No Tender story or gate is marked Done.
