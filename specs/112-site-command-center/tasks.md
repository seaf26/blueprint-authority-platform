# Tasks

- [x] 1. Add scoped daily-report list projection, BFF adapter/route, OpenAPI contract, and API tests.
- [x] 2. Add bilingual command-center UI with partial-load states, category summaries, and workflow links.
- [x] 3. Add existing workflow anchors, mount the command center at the top of Site, and link it from active project contracts.
- [x] 4. Verify focused API and web tests, formatting/lint, typecheck, and production build.

Verification note: all 154 web foundation tests, typecheck, production build, focused OpenAPI tests/lint, PHP syntax checks, and five API feature assertions passed. The focused API test command still exits with an existing MySQL migration teardown error while dropping `tender_technical_recommendations`, due to its foreign key from `tender_technical_recommendation_items`.
