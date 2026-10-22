# Shared contracts

These files define versioned shared vocabulary and labelled synthetic fixtures. They do not complete PL-01 or authorise any phase workflow.

Foundation compatibility is explicit: `foundation-scope-grant-v1.schema.json` preserves the accepted project-only grant contract at `scope-grant/v1`; `fixture-manifest.schema.json` and `foundation-access.fixture.json` remain on that legacy fixture-only contract. `scope-grant.schema.json` is the single canonical v2 grant contract, used only by `identity-project-fixture.schema.json` and `identity-project-access.fixture.json`.

The canonical slice models Company, one-company CustomerUser, distinct PlatformPrincipal, Role, Permission, opaque Session reference, Project Owner/creator/version data, and foreign appointment/tender/contract references. A grant always declares an explicit Company, Project, Tender or Contract scope and complete discipline/phase/record-state restrictions. Missing scope is never represented as broad access. Exact record-state codes, lifecycle policy, and settings defaults remain for later contracts; the fixture's Egypt values are examples.

`validate-contracts.mjs` compiles every declared schema and validates both suites. It checks references and derives the fixture's limited read outcomes and visible IDs/counts/source references from complete grants and foreign facts. The two mutation examples are labelled contract-only. It is not a JWT, SQL or production authorization engine, and fixture checks are not proof of runtime enforcement. Fixtures use no real people, company data, credentials, commercial values, or provider data.

Use Node 22 or later, run `npm ci --ignore-scripts --prefix contracts`, then run `node contracts/scripts/validate-contracts.mjs` and `node --test contracts/scripts/validate-contracts.test.mjs`.
