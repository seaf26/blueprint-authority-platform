# Tasks

- [x] Finish Owner-supplied accepted-format contract and package persistence checks.
- [x] Add registration-scoped evidence upload through ControlledEvidence with exact Tender/category scope and transactional Tender audit/outbox records.
- [x] Implement the first submission attempt using exact FileVersion IDs, format/explicit-expiry/deadline checks, server time, frozen evidence pins, idempotency and transactional audit/outbox.
- [x] Record late attempts with server attempted time and reason without creating a submitted attempt.
- [x] Add a Contractor-only read of its own prequalification requirements, deadlines, exact evidence-version metadata, and immutable attempt/decision history.
- [x] Connect that read, evidence upload, and exact-version submission flow to the Next.js dashboard through the server-side session and CSRF-protected routes.
- [x] Add a current-grant-filtered list of the Contractor company's published Tender registrations.
- [x] Add the My Tenders dashboard entry and links to each permitted prequalification workspace.
- [x] Add a read-only Owner evaluator queue, resolving submitted exact FileVersion IDs through ControlledEvidence and omitting private storage metadata.
- [x] Add a server-side dashboard view for the exact Tender evaluation queue.
- [x] Add grant-filtered evaluator Tender discovery and a My Tender reviews dashboard link to the queue.
- [x] Allow an authorized Owner evaluator to privately download only exact original evidence versions pinned to current undecided Tender submissions; record start/completion delivery audit events.
- [x] Scope centrally managed evaluator criteria versions to the exact project and platform-managed work field. Decisions require that exact active assignment and retain the criteria version; no pass threshold is invented or calculated.
- [x] Verify the one permitted resubmission after a Fail decision; preserve both attempts and decisions, and reject no-decision/third attempt within the configured window.
- [x] Deny unqualified access to restricted package files and sealed-bid submission.
- [ ] Configure and activate approved criteria content per project and work field; the platform must not seed a placeholder rubric or infer a pass threshold. No values, rubric content, or pass threshold have been supplied.
- [x] Connect the Owner evaluator queue and conditional decision form to the dashboard; keep submission unavailable until an active exact Project + Work Field criteria version is returned. Implementation and local evidence are recorded here; story acceptance remains open for end review.
- [x] Add the protected Tender setup dashboard for catalog and exact Project + Work Field criteria management; owner review and protected Platform grant provisioning remain open.
- [ ] Configure real criteria content for each Project + Work Field only after the responsible authority supplies the rubric, values and threshold.
- [x] Run full API suite and contract suite after the work-field contract change; preserve accepted requirements pins and report any pre-existing failures separately.
- [x] Update T-02 progress evidence after full current verification.
- [ ] Complete the BA-T03/BA-T04/BA-T05 criterion mapping after evaluator and bidder workflows are implemented.

## 2026-10-27 — Tender setup authority confirmed

- **Confirmed by owner:** a protected Platform operational authority may manage the platform work-field catalog and create immutable qualification-criteria versions assigned to an exact Project + Work Field.
- **Boundary:** this authority grants catalog/criteria management only. It grants no Tender creation/publication, bidder evaluation, award, or bid-opening permission.
- **Implementation status:** not implemented. The catalog and criteria setup gap is now authorized for implementation; criteria content, field-specific values, and pass thresholds remain owner-supplied per Project + Work Field and must not be invented or seeded.
- **Next Tender task:** expose scoped catalog/criteria management using existing tables if they fully support immutable versions; prove allow/deny by exact operational role and prove this authority cannot perform Tender/evaluation/award/opening actions. Update the API contract only if required by actual existing schema and approved stories.

## 2026-10-27 checkpoint — evaluator queue and criteria-gated decision UI

- **Starting revision:** `eacc924` on `feature/dashboard-login-action-gates`; preserve the existing dirty worktree.
- **Owned files:** Tender evaluation queue service/repository and MySQL feature tests; web evaluator queue parsing, BFF, same-origin route, and evaluator page/client form; this task and verification record.
- **Required behavior:** return only the exact active Project + Work Field criteria ID/version/document and current registration record version; render the criteria supplied by the API; allow Pass/Fail submission only when criteria are active; do not infer a pass threshold or score maximum. Keep bearer credentials server-side and protect mutation with trusted-origin, CSRF, strict fields, and idempotency.
- **Checks:** focused MySQL Tender tests, focused web data/BFF tests, web typecheck and Biome, Pint/PHPStan for touched API, and diff check. Aggregate evidence pins remain unchanged.
- **Next dependency:** approved criteria content and an authoritative management path are still required before any real evaluator sees an enabled form.
- **Checkpoint result:** API feature file 15/15 (130 assertions); web foundation 75/75; typecheck, targeted Biome, production build, Pint, PHPStan and OpenAPI lint passed. The evaluator flow is conditional and pending owner review. The full contract suite's remaining two failures are the known accepted-evidence pin mismatches; the separate stale Contracts example and its focused test are corrected.

Latest local evidence (2026-10-26): full MySQL API suite passes (241 tests, 1,503 assertions); focused Tender publication/evaluator checks pass (17 tests, 146 assertions); Pint passes; PHPStan passes with 512M memory (0 errors); OpenAPI lint passes all 9 documents with existing warnings. The full contract suite runs 365 tests: 363 pass and 2 fail because accepted EV-TENDER/BA-T09 and EV-CONTRACTS/BA-M12 snapshots/pins do not match changed public operations. Those accepted pins were not edited. A platform work-field catalog and exact project+field criteria assignment now gate publication and evaluation; no work-field values or criteria content are seeded. Remaining: authoritative catalog population/management, approved project+field rubric content and threshold, publication/evaluator UI, restricted file access, and sealed-bid enforcement.

The user confirmed that Tender criteria are centrally managed but vary from project to project and field to field (2026-10-26), and selected a platform-managed work-field list. The approved story still requires each evaluation to record its criteria version and score. The field catalog values, criteria content, and any passing threshold are not present in the approved requirements; do not assume the five Design disciplines are the work-field taxonomy, seed placeholder fields or rubric content, or infer a pass threshold. Runtime publication requires an active catalog field; evaluation requires an active criteria assignment for the exact project and field. The catalog is currently read-only, with no management authority or UI; resolve that before adding writes.

## 2026-10-27 — catalog and criteria management API implemented locally

- Owner confirmed only a protected Platform operational authority may manage catalog/criteria records, and only the protected Platform admin flow may assign that narrow permission.
- The Tender setup API now requires an existing active Platform-company grant for exact `platform-tender-operations` and `tender.setup.manage`. It grants no publish/evaluate/award/opening authority and does not provision the grant.
- Catalog and immutable criteria-version APIs are implemented and independently verified. Criteria versions are durably bound to their originating Project + Work Field; activation cannot move them across pairs.
- Exact tests and checks are in `specs/087-tender-setup-administration/verification.md`. Story/gate acceptance remains open.
- Still unresolved: protected grant provisioning flow, actual work-field values, operator-supplied project/field criteria content and any threshold, administration dashboard, and owner acceptance. Do not invent or seed these values.

## 2026-10-28 — Tender setup dashboard added locally

- The dashboard now reads and changes catalog/criteria through the existing protected API, using the server-side session and strict CSRF-protected BFF commands.
- No catalog values or criteria content were seeded. Project selection remains explicit UUID entry because no Platform project-directory contract exists.
- See `specs/090-tender-setup-dashboard/verification.md` for the 127-test, Node 24 typecheck, isolated production build, Biome, and diff evidence.
- Still blocked for an authorized operator walkthrough: the protected Platform admin grant flow is absent. The existing approved first-administrator contract does not define the initial Platform principal or its entitlement profile; no Platform admin grant was seeded.
