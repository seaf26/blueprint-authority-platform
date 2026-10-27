# Verification

- **RED:** MySQL `SubmitIpcClaimTest` accepted the mixed-BOQ claim with HTTP 201; regression expected `IPC_LINES_MUST_SHARE_WORK_ITEM` and no writes.
- **GREEN:** `DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=blueprint_authority_payments_work_20261027 php artisan test --filter=SubmitIpcClaimTest` — 4 tests / 67 assertions passed. This includes same-work-item A/B sources with Grade B warning, mixed-work-item rejection without claim/receipt/audit/outbox writes, retry replay, and the Site MySQL source-reader test.
- `node --test scripts/dashboard-data.test.mjs` under Node 22.23.2 — 99 passed / 0 failed.
- `node --test scripts/validate-payments-closeout.test.mjs` under Node 22.23.2 — 22 passed / 0 failed.
- Redocly OpenAPI lint for `payments-closeout.yaml` under Node 22.23.2 — valid.
- Web typecheck and production build under Node 22.23.2 — passed; the Contract work-item selector uses shared `Select` components.
- Changed web files Biome — passed; API Pint — passed; PHPStan on Payments and Site source-port files/tests — 0 errors; `git diff --check` — passed.

The work-item reference is exposed only as the current signed Contract item ID; private evidence storage pins remain stripped from the dashboard response. All changes remain local and unreviewed. No story or gate is marked Done.
