# Tasks — Company subscription foundation

- [x] Add MySQL schema for platform plans and immutable plan versions.
- [x] Add company subscription, period history, and a separate immutable platform subscription ledger.
- [x] Add Eloquent entities and relationships for the new module.
- [x] Verify no plan values are seeded and append-only rows cannot be edited.
- [x] Add company Billing Admin policy and a current-company subscription read; do not return another company's data.
- [ ] Expose the current server-derived Contract/Site mutation entitlement in the authenticated read response, outside the cached subscription projection; source implementation and regression/contract changes are present (2026-11-14), but executable checks remain deferred to the coordinated bulk pass.
- [x] Add immutable, company/plan-version-bound checkout records and provider callback inbox; process verified success atomically and deduplicate exact provider transaction retries.
- [x] Create a paid period only from a verified success callback; anchor renewals to the prior verified period end and store period boundaries in UTC.
- [ ] Create Paymob checkout intentions and expose a user checkout flow after plan pricing and provider setup are validated; no live checkout is configured.
- [x] Add tests for one subscription across consultant capacities and ledger separation from penalties.
- [x] Add a read-only dashboard billing view using the authenticated server-side session and the API read contract.
- [ ] Validate plan prices and entitlement limits with the product owner. Period interval uses the accepted plan version; times are UTC and renewals anchor to the prior verified period end.
- [ ] Connect Paymob only after provider setup is approved; no real payments in local development.
