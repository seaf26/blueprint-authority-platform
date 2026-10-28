# PL-14 slice: company-scoped subscription read projection

- **Owned files:** CompanySubscriptions read service/cache, Paymob callback service, focused API tests, this brief and verification note.
- **Required contracts:** PL-14 (MySQL authoritative, scoped cache projection, after-commit invalidation); the approved Paymob callback rule (only verified matching success activates one exact company/plan period).
- **Scope:** Cache only the authenticated Billing Admin's company subscription read projection. Recheck active account/company and Billing Admin authority from MySQL before every cache lookup. Use a company-scoped Redis key/tag; Redis failure falls back to the existing MySQL read. Invalidate only after a successful subscription activation commits. No cache is used for mutation authorization.
- **Exclusions:** No project/contract queue caching, entitlement decision caching, provider setup, prices, redirects, notifications, or changes to API response shape.
- **Checks:** focused read/cache and Paymob callback tests, relevant CompanySubscriptions suite, Pint, PHPStan, contract/OpenAPI validation, `git diff --check`.
- **Starting revision:** `a00d098aad5c5ffef992f99b71a29e4615972f8d` on `feature/company-entitlement-resolver`.
- **Next dependency:** PL-14 still needs queue projections and invalidation for grant, subscription and workflow updates; owner review remains open.
