# Shared contracts

These files define only the foundation vocabulary: response envelopes, current scoped grants, transactional-outbox event shape, and labelled synthetic fixtures. They do not complete PL-01 or authorise any phase workflow.

Use Node 22 or later, run `npm ci --ignore-scripts --prefix contracts`, then run `node contracts/scripts/validate-contracts.mjs` and `node --test contracts/scripts/validate-contracts.test.mjs`. The validator executes the JSON Schemas and checks fixture references across the synthetic Identity grants and Projects records. Fixtures use no real people, company data, credentials, commercial values, or provider data. These records do not define any phase workflow or grant live access.
