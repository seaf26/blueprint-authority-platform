# Verification — Site RFI API contracts and private detail projection

## Baseline

- Starting revision: `c9f33e05a4405635f0af0f868f64745f2fcf5cd3`.
- Site RFI behavior and exact route shapes were reviewed in the controller, service, and `SiteRfiTest`.
- New regressions failed as expected before the fix: RFI detail exposed raw stored attachment metadata and omitted the safe filename projection; the contract test found all three operations absent.
- MySQL test schema: `blueprint_authority_rfi_openapi_20261028` (disposable DBngin schema; drop after verification).

## Final checks

- Site RFI feature class on DBngin MySQL: **24 tests, 180 assertions passed**.
- New OpenAPI contract test on Node `v24.19.0`: **3 tests passed**.
- Runtime route/OpenAPI coverage validator: passed; all three Site RFI routes now resolve to approved phase operations and aggregate registrations.
- Redocly lint: all **9 contract documents passed**, with one existing health-route 4XX warning.
- `git diff --check`: passed.
- Full `npm test` is not green: **415/419 passed**. Four unrelated failures remain: stale existing `EV-TENDER/BA-T09` evidence pins in two PL-01 tests, and the pre-existing Contractor drawing OpenAPI check appears twice because it is both imported into and separately invoked by the package test runner. The new Site RFI tests passed.

## Remaining limitations

- Fresh independent review completed in verification chat `01a180af-0fb2-7ac2-91dc-fd1134469a14`; no code or contract mismatch was confirmed. The verifier independently passed the Node 24 contract test (3/3), route coverage, Redocly lint (same health-route warning), and `git diff --check`.
- The verifier's separate SiteRfiTest rerun was interrupted by the disposable schema being absent during test setup (23/24 tests, 172 assertions before the setup failure). The earlier complete local run remains green at 24/24 tests and 180 assertions. The temporary schema was dropped after verification.
- The full contract test suite remains blocked by the unrelated failures above; accepted evidence pins were not changed.
- Owner acceptance remains open; no story is marked complete.
- No push, merge, deployment, provider activation, or real payment action occurred.
