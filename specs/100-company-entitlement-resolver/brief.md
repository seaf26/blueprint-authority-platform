# PL-13 Task 1 — Resolve current company mutation entitlement

- **Status:** implementation slice in progress; owner/story acceptance remains open.
- **Starting revision:** `08bbbfcf993b5ee171567c9c43af07c36f8a4f8d` on `feature/identity-audit-event-integration`.
- **Branch:** `feature/company-entitlement-resolver`.
- **Authority:** PL-13 plus explicit DEC-22/DEC-23 in the 75-task and decision databases. A verified current period permits Contract/Site mutation; a seven-calendar-day Grace follows expiry; invited bidding and durable LOA history remain exempt; ordinary scoped grants remain separately required. Prices, plan limits, provider setup and construction-payment ledgers are unchanged.
- **Owned files:** CompanySubscriptions entitlement repository interface and Eloquent adapter, entitlement status/service, focused MySQL-backed tests, this brief and verification record. No route guards or public response contract in this first slice.
- **Behavior:** evaluate only a company's server-owned subscription and latest verified period; pending callbacks/periods do not grant access. Use a half-open UTC interval (`start <= now < end`) and a seven-calendar-day Grace after verified expiry. Return a status only; do not grant an Identity role or mutate records.
- **Checks:** TDD focused tests for active, not-yet-effective, grace boundary, expired, pending/unmatched, missing subscription, and company isolation; then Pint, PHPStan, `git diff --check`, and relevant contract tests. Use disposable DBngin MySQL if available.
- **Next dependency:** wire the resolver into the Contract/Site command authorization boundary without blocking read/export, invited Tender work, or LOA acceptance; that follow-up needs explicit endpoint coverage and an API error/recovery contract.
