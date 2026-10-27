# Tasks — PL-01 phase event integration

- [x] Verify clean candidate inputs and create local integration branch from
  `72a7f2710337aacad6da0530deb4e76c82d3b1a8`.
- [x] Preserve the five frozen candidate histories with provenance and exact
  verified heads in ancestry.
- [x] Red: add cross-phase validator tests for a valid joined lineage and each
  required corruption/authority/transport rejection.
- [x] Green: implement only the schema, fixture, validator and registrations
  needed for those tests.
- [x] Aggregate OpenAPI/Redocly validation and record public/internal transport
  parity and known unmodeled/boundary gaps.
- [x] Execute final diff/reference hygiene, commit the local candidate, and
  complete fresh independent verification.

### Aggregate OpenAPI registration follow-up (2026-10-27; local, not owner-accepted)

- The integration test exposed Site RFI/manual NCR API operations present in `phases/site.yaml` but absent from the aggregate API file. Added only the missing path references in `contracts/openapi/v1.yaml`; did not rewrite phase definitions or accepted evidence pins.
- Exact checks: `node --test scripts/validate-phase-integration.test.mjs` passed (`8/8`); `npm run lint:openapi` passed for all 9 public documents; `git diff --check` passed.
- The full contract suite still has stale accepted Evidence-pin failures (EV-TENDER and EV-SITE) reported separately. No story is marked Done and no commit/push/merge/deployment occurred.

### Payments and Contracts validator registration (2026-10-27; local, not owner-accepted)

- The shared integration gate now runs the Payments/closeout and Contracts phase validators, in addition to Design and Tender. Their phase OpenAPI documents were already included in aggregate operation comparison.
- Regression tests inject malformed fixtures and prove each registered validator returns a namespaced integration failure. The test-first check failed before each registration and passed after.
- Verification: `node --test contracts/scripts/validate-phase-integration.test.mjs contracts/scripts/validate-contracts-phase.test.mjs` passed (`33/33`); `node contracts/scripts/validate-phase-integration.mjs` and `node contracts/scripts/validate-contracts-phase.mjs` passed; `git diff --check` passed.
- Synthetic contract validation only. This does not implement Contracts signing/activation, payment API behavior, rates, reservation timing, or provider/bank effects. Owner review remains open; no story marked Done, no commit/push/merge/deployment.
