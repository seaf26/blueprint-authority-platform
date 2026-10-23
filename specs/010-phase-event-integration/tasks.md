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
