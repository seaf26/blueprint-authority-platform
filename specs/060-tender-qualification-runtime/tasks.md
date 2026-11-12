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
- [x] Scope centrally managed evaluator criteria versions to the exact project and platform-managed work field for the later technical-scoring workflow. This does not apply to prequalification, which is Pass/Fail against the package requirements version.
- [x] Verify the one permitted resubmission after a Fail decision; preserve both attempts and decisions, and reject no-decision/third attempt within the configured window.
- [x] Deny unqualified access to restricted package files and sealed-bid submission.
- [ ] Configure and activate approved post-price-opening technical criteria per project and work field; the platform must not seed a placeholder rubric or infer a pass threshold. No values, rubric content, or pass threshold have been supplied.
- [x] Connect the Owner prequalification evaluator queue and Pass/Fail decision form to the dashboard; bind decisions to the exact package requirements version and omit score and central criteria fields. Implementation and local evidence are recorded here; story acceptance remains open for end review.
- [x] Add the protected Tender setup dashboard for catalog and exact Project + Work Field criteria management; owner review and protected Platform grant provisioning remain open.
- [ ] Configure real post-price-opening technical criteria for each Project + Work Field only after the responsible authority supplies the rubric, values and threshold. Financial opening/scoring remain closed pending an approved opening method.
- [x] Run full API suite and contract suite after the work-field contract change; preserve accepted requirements pins and report any pre-existing failures separately.
- [x] Update T-02 progress evidence after full current verification.
- [ ] Complete owner review of the T-02 / BA-T05 Pass/Fail and exact package-requirements alignment; no status is closed by implementation evidence alone.

## 2026-11-05 — approved T-02 / BA-T05 stage alignment

- **Owner decision:** prequalification before bid opening is Pass/Fail only. Each decision binds the exact immutable package requirements version, attempt and pinned evidence, evaluator, and decision time; it has no score or central criteria ID/version.
- Weighted technical and financial scoring belongs after price opening. Preserve the separate post-opening technical assessment workflow. Financial opening and financial scoring remain closed until an approved opening method exists; do not infer rubric/catalog values or thresholds.
- The historical centrally managed criteria/score requirement applies to the later technical-scoring stage only. It does not authorize prequalification scoring or financial opening/scoring.
- [ ] Review and accept the T-02 / BA-T05 contract and implementation alignment; story and gate status remain open.

## 2026-11-05 — verification after Owner stage decision

- **Focused MySQL API:** `php artisan test tests/Feature/Tender/TenderPrequalificationSubmissionTest.php` passed 18/18 (137 assertions), including exact requirements-version binding, resubmission, denial, and exclusion of legacy rubric/score data from pre-qualification.
- **Static and contracts:** targeted Pint and PHPStan passed; OpenAPI lint passed for 9 documents. Full contract suite passed 453/455; the two failures are current PL-01 accepted-pin drift for EV-TENDER. Those pins remain unchanged pending the approved evidence-review process.
- **Web local preview:** role buttons and server-side local sign-in worked for Owner, Consultant, and Contractor; the shortcut remains explicitly local-development-only. Web targeted Biome and TypeScript checks passed; build was not run because only 417 MiB was free.
- T-02 / BA-T05 remains open for Owner review. Post-price-opening technical criteria, grant provisioning, financial opening controls, and downstream Tender/Contract dependencies are not complete. No story or gate is marked Done.

## 2026-10-27 — Tender setup authority confirmed

- **Confirmed by owner:** a protected Platform operational authority may manage the platform work-field catalog and create immutable qualification-criteria versions assigned to an exact Project + Work Field.
- **Boundary:** this authority grants catalog/criteria management only. It grants no Tender creation/publication, bidder evaluation, award, or bid-opening permission.
- **Implementation status:** catalog and immutable criteria-version APIs are implemented in `specs/087-tender-setup-administration/`; the protected setup dashboard is implemented in `specs/090-tender-setup-dashboard/`. Criteria content, field-specific values, and pass thresholds remain owner-supplied per Project + Work Field and must not be invented or seeded.
- **Remaining Tender dependencies:** a protected Platform grant-provisioning flow (including the unresolved first Platform administrator authority), owner-supplied work-field and criteria content, official opening controls, award/LOA work, and owner review. Do not repeat catalog/criteria API or dashboard implementation.

## 2026-10-27 checkpoint — evaluator queue and criteria-gated decision UI

- **Starting revision:** `eacc924` on `feature/dashboard-login-action-gates`; preserve the existing dirty worktree.
- **Owned files:** Tender evaluation queue service/repository and MySQL feature tests; web evaluator queue parsing, BFF, same-origin route, and evaluator page/client form; this task and verification record.
- **Required behavior:** return only the exact active Project + Work Field criteria ID/version/document and current registration record version; render the criteria supplied by the API; allow Pass/Fail submission only when criteria are active; do not infer a pass threshold or score maximum. Keep bearer credentials server-side and protect mutation with trusted-origin, CSRF, strict fields, and idempotency.
- **Checks:** focused MySQL Tender tests, focused web data/BFF tests, web typecheck and Biome, Pint/PHPStan for touched API, and diff check. Aggregate evidence pins remain unchanged.
- **Next dependency at that checkpoint:** approved criteria content and management provisioning were still required before an evaluator form could be used with real records. The protected setup API and dashboard were added in later checkpoints; initial Platform grant authority and real criteria content remain open.
- **Checkpoint result:** API feature file 15/15 (130 assertions); web foundation 75/75; typecheck, targeted Biome, production build, Pint, PHPStan and OpenAPI lint passed. The evaluator flow is conditional and pending owner review. The full contract suite's remaining two failures are the known accepted-evidence pin mismatches; the separate stale Contracts example and its focused test are corrected.

Historical status at the 2026-10-26 checkpoint: full MySQL API suite passed (241 tests, 1,503 assertions); focused Tender publication/evaluator checks passed (17 tests, 146 assertions); Pint, PHPStan, and OpenAPI lint passed. At that point catalog management, publication/evaluator UI, restricted package-file access, and sealed-bid enforcement remained open. Later checkpoints below record those implementations.

The user confirmed that Tender criteria are centrally managed but vary by project and work field (2026-10-26), and selected a platform-managed work-field list. Evaluation must retain the criteria version and score. The field catalog values, criteria content, and any passing threshold remain owner-supplied; do not assume the five Design disciplines are the work-field taxonomy, seed placeholder fields or rubric content, or infer a pass threshold. Runtime publication requires an active catalog field; evaluation requires an active criteria assignment for the exact Project + Work Field. Catalog management APIs and the setup dashboard are implemented in later checkpoints; authorized use still depends on protected Platform grant provisioning.

## 2026-10-27 — catalog and criteria management API implemented locally

- Owner confirmed only a protected Platform operational authority may manage catalog/criteria records, and only the protected Platform admin flow may assign that narrow permission.
- The Tender setup API now requires an existing active Platform-company grant for exact `platform-tender-operations` and `tender.setup.manage`. It grants no publish/evaluate/award/opening authority and does not provision the grant.
- Catalog and immutable criteria-version APIs are implemented and independently verified. Criteria versions are durably bound to their originating Project + Work Field; activation cannot move them across pairs.
- Exact tests and checks are in `specs/087-tender-setup-administration/verification.md`. Story/gate acceptance remains open.
- Still unresolved at this checkpoint: protected grant provisioning flow, actual work-field values, operator-supplied Project/Work Field criteria content and any threshold, and owner acceptance. Do not invent or seed these values. The setup dashboard was added in the following checkpoint.

## 2026-10-28 — Tender setup dashboard added locally

- The dashboard now reads and changes catalog/criteria through the existing protected API, using the server-side session and strict CSRF-protected BFF commands.
- No catalog values or criteria content were seeded. Project selection remains explicit UUID entry because no Platform project-directory contract exists.
- See `specs/090-tender-setup-dashboard/verification.md` for the 127-test, Node 24 typecheck, isolated production build, Biome, and diff evidence.
- Still blocked for an authorized operator walkthrough: the protected Platform admin grant flow is absent. The existing approved first-administrator contract does not define the initial Platform principal or its entitlement profile; no Platform admin grant was seeded.


## 2026-10-28 — consolidated status

- Registration, prequalification submission/review, private exact-version evidence, evaluator queue, qualification dashboard, work-field/criteria management APIs, and setup dashboard have local implementation evidence in this task and linked slices. This does not complete Tender stories or gates.
- Sealed financial envelope and immutable submission receipt implementation are recorded in `specs/078-tender-pre-opening-financial-containment/` and `specs/081-tender-bid-dashboard-envelope-contract/`.
- Still open: protected Platform grant provisioning and first Platform administrator authority; owner-supplied catalog/rubric values and any pass threshold; official opening/key lifecycle controls; award/LOA and Contract-signature dependencies; aggregate evidence-pin reconciliation; and Seaf's end review. No placeholder values, thresholds, or administrator grants were seeded.
