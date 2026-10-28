# Tasks

- [x] Capture source criteria, ownership, contracts, checks, and integration boundary.
- [x] Create Tender JSON schemas and a closed synthetic fixture schema.
- [x] Implement deterministic phase validator and focused semantic tests.
- [x] Define/lint/bundle standalone Tender OpenAPI 3.1 contract.
- [x] Run focused and inherited regression checks; record evidence for fresh verification.
- [x] Fresh independent review corrected authority, original Design evidence ownership, qualification and addendum guards, two-bid opening, LOA handoff, retry/event binding and public DTO boundaries; rerun under Node 22 and record exact criterion gaps in verification.md.
- [x] Cross-phase correction binds all six registered Design drawing revisions across five frozen discipline packages to the Tender issue, preserving original drawing-revision ownership and company scope; verify the source/member/read API parity and missing-sixth denial.

Next dependency: serial integrator registers this phase validator/fixture and standalone API after reviewing the proposed wire mapping. No shared v2 alternative is needed for the current source-reference handoff. Owner review remains required before the story or gate can be marked Done.

## 2026-10-27 task brief — Tender clarification inbox and answer dashboard

- **Task ID:** Tender clarification inbox (unassigned follow-on slice to BA-T03/BA-T04/BA-T05 mapping).
- **Starting revision:** `eacc924` on `feature/dashboard-login-action-gates`; the worktree is already dirty and all pre-existing changes must be preserved.
- **Owned files:** Tender clarification repository/service/controller/route and focused MySQL test; Tender OpenAPI; session-bound BFF adapter, strict same-origin answer route, dashboard inbox/action components and focused web tests; this task record and verification record.
- **Required contracts:** `specs/006-tender-contracts/spec.md`, current Tender clarification and addendum operations, `apps/api/AGENTS.md`, `apps/web/AGENTS.md`.
- **Required checks:** focused MySQL Tender behavior; contract validation/OpenAPI lint; focused web data/BFF checks; Pint/PHPStan; web lint/typecheck/build; diff inspection.
- **Scope guard:** No prices, award, letter-of-award acceptance, signature effect, provider setup, opening-minute effect, catalog administration, criterion thresholds, or changes to existing package/bid/document/addendum boundaries. A scope-change answer remains pending until the existing Owner addendum flow issues a numbered addendum.
- **Next dependency:** final owner review remains required; independent award/LOA work remains blocked on the signed-opening-minutes/legal-signature decision.

### Local implementation checkpoint — clarification answer path (2026-10-27; review pending)

- Implemented the missing same-origin BFF answer adapter and strict authenticated route for the existing API answer command. The route validates exact Tender/clarification UUIDs, CSRF and trusted origin, idempotency key, current question/record versions, allowed dispositions, and the required out-of-scope reason.
- Added the appointed Project Director answer form to the existing private clarification queue. Answers use the server-provided question and record versions; ScopeChangePending remains pending until the existing Owner addendum flow publishes a numbered addendum.
- Existing Contractor question submission UI, API endpoint, API listing/read privacy and contracts were reused; no parallel endpoints or additional authority source were added. No story is marked Done.
- Node 22 dashboard-data tests passed (73/73); full web foundation tests passed (87/87); Next.js typecheck passed; Biome check passed for the new route, answer UI, page and tests. The shared BFF file has existing formatter diagnostics from prior local work, so it was not mass-formatted. MySQL API suite passed (307/307, 2,273 assertions); Pint and PHPStan passed. Isolated Next production build passed using Webpack; its manifest includes the answer route. Aggregate contract validation remains red on accepted stale EV-TENDER/EV-CONTRACTS/EV-SITE evidence pins and was not rewritten. Fresh verification is complete; no story is marked Done.
