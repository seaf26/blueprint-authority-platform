# PL-13 Task 2 — Gate Contract and Site mutations

- **Status:** implementation slice in progress.
- **Starting revision:** `f3a8b8b71bde82c67c6e8bb812e93327e131b570` on `feature/company-entitlement-resolver`.
- **Authority:** PL-13, BA-SUB03/04, and resolved DEC-22/DEC-23. Require Active or Grace for Contract/Site state-changing operations. Do not gate reads/exports, invited-bidder Tender operations, or the accepted LOA record. Ordinary scoped authorization and separation-of-duties policies remain necessary.
- **Owned files:** CompanySubscriptions HTTP middleware, API route bindings for Site mutations and Contract site-handover mutations only, API error schemas in Contracts/Site phase contracts, middleware/route-regression tests, and this verification record.
- **Failure response:** HTTP 403 `COMPANY_SUBSCRIPTION_REQUIRED`, with a fixed billing recovery path `/dashboard/billing`; disclose no price, plan limit, provider details, or other company's subscription. No plan defaults are introduced.
- **Checks:** prove expired/pending request denial before request validation or mutation, Active/Grace pass-through to ordinary route authorization, route inventory coverage for all selected mutating routes, and no gate on reads, Tender bidder actions, or unrelated phase routes. Run focused MySQL tests, OpenAPI lint, phase integration validator, Pint, PHPStan, and diff checks.
- **Next dependency:** verify invited-bidder registration/qualification/bid and accepted-LOA preservation against persisted paths; then continue entitlement policy across all contract/site writes and verify the separate read/export and company-isolation rules.
