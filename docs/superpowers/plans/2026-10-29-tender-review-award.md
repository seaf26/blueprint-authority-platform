# Tender Review and Award Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` to implement this plan task-by-task. Each task ends with focused tests and review before dependent work proceeds. Keep tasks serial; do not start a dependent task before its predecessor is complete and reviewed.

**Goal:** Extend the Tender and Site APIs to support versioned technical evaluation, addenda/resubmissions, trusted clarification correlation and named-team approval gates. Financial-envelope opening, BOQ prices, price review, recommendation, award, LOA, and Tender-to-Contracts handoff are deferred.

**Architecture:** Keep Tender as the owner of technical evaluation configuration, sealed bid evidence, addenda and clarification correlation. Keep Site as owner of post-award team changes and commencement gating. Persist authoritative state in MySQL through scoped services/repositories; reuse existing controlled-evidence, authorization, audit and outbox boundaries. Public contracts never disclose BOQ rates or accept financial scores; incoming email sender identity comes only from a trusted internal adapter after future provider-signature verification.

**Tech Stack:** Laravel/PHP API, MySQL, existing Eloquent repository/service pattern, OpenAPI YAML/JSON Schema, Node contract validators, PHPUnit feature tests.

**Spec:** `specs/111-tender-review-award/spec.md`.

## Current status (2026-10-30)

The current independent verifier's focused results are historical evidence only; full API, repository-wide contracts, and broader phase checks remain incomplete. PL-14 resolves the previous scope uncertainty: financial-envelope opening, BOQ pricing, price review, and financial scoring are closed. Public BOQ-rate/financial-score contracts are removed and Tender evaluation rejects financial criteria. Recommendation, award, LOA, and Tender-to-Contracts handoff are deferred pending a separately approved secure financial-opening and price-review design. The public inbound-email route remains removed; only a trusted internal adapter may provide sender identity after future provider-signature verification, with audit/outbox evidence references for unmatched or ambiguous replies. Tasks 1–2 and 4–6 remain partial; preserve the PL-01 accepted-artifact pins pending the Owner gate.

**Owner scope update (2026-10-30):** Future financial/recommendation/award concepts must remain opaque and non-operational in this slice. Do not define or persist bid price, evaluated amount, contract value, or equivalent monetary fields in Tender schemas, fixtures, or Tender handoff examples. Do not add active Tender routes or commands for financial opening/review, comparison, recommendation, award, or LOA. The existing sealed encrypted-envelope selector and opaque reference may remain solely as sealed submission evidence; it must not reveal, parse, compare, or score its contents. Existing Contracts-owned contract amount fields remain owned by Contracts and are outside Tender. Earlier detailed plan steps that specify BOQ rates, financial scoring, recommendation/award runtime, LOA, or a Tender award handoff are superseded and deferred; continue only independent technical evaluation, addenda/revisions, clarification, and team/Site approval work. This update narrows the implementation plan and does not mark deferred tasks complete.

## Global Constraints

- Preliminary package-specific Pass/Fail eligibility stays before bid submission; only technical assessment is in scope. Financial-envelope opening, BOQ prices, price review, and financial scoring are closed.
- No universal price-plus-qualification formula, threshold, committee quorum, or legal rule is invented.
- Recommendation, award, LOA, and Tender-to-Contracts handoff are deferred until a secure financial opening and price review are separately approved.
- MySQL remains authoritative; preserve exact package, criteria, BOQ, bid, addendum, deadline, decision and evidence versions.
- All development tests use synthetic data; do not send real email, issue a live award, sign/activate a contract, deploy, stage, or cause a payment/provider effect.
- The browser UI remains deferred pending auth/session decisions.
- Every state transition rechecks current project/tender scope and version in a transaction, and persists state/audit/outbox atomically.
- Do not overwrite submitted bids, published criteria, addenda, approvals, or audit history; record new immutable versions.
- No commit or branch operations are part of this plan.
- TEN-01 v1 remains unchanged. The Notion page `Tender — module review` contains the approved, dated successor addendum `TEN-01 successor addendum — 2026-10-29 — v1.1`, referencing TEN-01 v1. This amendment was recorded on 2026-10-29; do not edit TEN-01 v1 in place.
- The recorded successor addendum contains only resolutions explicitly approved in Seaf's 2026-10-29 task: per-criterion score attribution to assessor/evidence/exact bid and package versions; recommendation and selection of compliant alternatives as a distinct award option while preserving immutable base bid/scope/value; exact awarded bid and team references at the Contracts handoff; explicit user confirmation before clarification dispatch with fake-transport acceptance coverage and no live provider; and the requirements in the approved design copy. Add no inferred decisions.

### Task 0: Record the approved TEN-01 successor addendum (completed)

**Owner:** Seaf.
**Owned record:** Notion page `Tender — module review`; source TEN-01 v1 remains unchanged.
**Status:** Completed and recorded on 2026-10-29. The Notion page contains the dated v1.1 successor addendum referencing TEN-01 v1; TEN-01 v1 remains unchanged.

- [x] The approved resolutions are recorded in the dated/versioned section above, with explicit reference to TEN-01 v1.
- [x] The recorded amendment is v1.1, dated 2026-10-29; TEN-01 v1 remains unchanged.
- [x] Task 0 is complete. Before implementation begins, Seaf must approve this exact plan under the Owner review gate below.

## Review Focus

- A bid priced against a stale BOQ or criteria version must be rejected or explicitly tied to the exact permitted version; it must never inherit the latest package silently.
- Two concurrent bid revisions at/near the current close must leave one valid current version and retain every prior version; verify serialization on MySQL, not SQLite alone.
- A clarification email with duplicate ID, mismatched sender, missing/invalid correlation token, or ambiguous bidder must be idempotently quarantined, never attached by guess.
- A recommendation approved by its author, or against stale committee/authority configuration, must fail without partial award/audit/outbox state.
- A CV scoped to another company/tender, or a proposed Site team member without current Consultant approval, must not be exposed or allowed to commence.

---

### Task 1: Align Tender and Site contracts and synthetic fixtures

**Files:**
- Modify: `contracts/openapi/phases/tender.yaml`
- Modify: `contracts/openapi/phases/contracts-phase.yaml`
- Modify: `contracts/openapi/phases/site.yaml`
- Modify: `contracts/schemas/tender-contracts.schema.json`
- Modify: `contracts/schemas/tender-fixture.schema.json`
- Modify: `contracts/fixtures/tender.fixture.json`
- Modify: `contracts/scripts/validate-tender.mjs`
- Modify: `contracts/scripts/validate-tender.test.mjs`
- Modify: `contracts/fixtures/site.fixture.json`
- Modify: `contracts/schemas/site-contracts.schema.json`
- Modify: `contracts/schemas/site-fixture.schema.json`
- Modify: `contracts/scripts/validate-site.mjs`
- Modify: `contracts/scripts/validate-site.test.mjs`
- Modify: `contracts/schemas/contracts-phase-contracts.schema.json`
- Modify: `contracts/schemas/contracts-phase-fixture.schema.json`
- Modify: `contracts/fixtures/contracts-phase.fixture.json`
- Modify: `contracts/scripts/validate-contracts-phase.mjs`
- Modify: `contracts/scripts/validate-contracts-phase.test.mjs`
- Modify: `contracts/fixtures/phase-integration.fixture.json`
- Modify: `contracts/schemas/phase-integration-fixture.schema.json`
- Modify: `contracts/scripts/validate-phase-integration.mjs`
- Modify: `contracts/scripts/validate-phase-integration.test.mjs`
- Test: `contracts/scripts/validate-tender.test.mjs` and the Site phase validator test.
- Test: `contracts/scripts/validate-contracts-phase.test.mjs` and `contracts/scripts/validate-phase-integration.test.mjs` for the Tender → Contracts award handoff.

**Interfaces:**
- Consumes: owner-approved acceptance criteria in `specs/111-tender-review-award/spec.md`; existing `SealedBidCommand`, `RecommendationCommand`, `AwardApprovalCommand`, clarification, addendum and Site schemas.
- Produces: OpenAPI/JSON Schema shapes for `TenderEvaluationConfiguration`, `TenderEvaluationCriterion`, `TenderCriterionScore` (assessor, evidence, exact bid and package versions required), `TenderBidLinePrice`, `TenderBidAlternative`, `TenderQualificationAssessment`, `TenderCommitteeRecommendation`, `TenderApprovalPath`, `TenderBidRevision`, `TenderCommitteeClarificationRequest`, `TenderClarificationEmailReply`, `TenderBidTeamMember`, `SiteTeamChangeRequest` and `SiteTeamCommencementCommand`. Preserve existing names where an equivalent type already exists. Contracts handoff acceptance must carry exact awarded bid/version and exact awarded team-member/CV evidence references/versions; identify the Contracts-owned schema and fixture paths before modifying them.

- [ ] **Step 1: Write failing contract tests** for invalid weight/scale definitions; missing criterion assessor, evidence, bid-version or package-version reference (and mismatched references); changed published criteria without an allowed versioned addendum; variable BOQ quantities; missing item-level base price; recommendation and selection of a compliant alternative as a separate award option while proving base bid/scope/value remain unchanged; self-approval; invalid bid revision cutoff; mismatched email correlation/sender; exact awarded bid/team references at the Contracts handoff; and unapproved Site commencement.
- [ ] **Step 2: Run the focused tests to verify they fail** with the expected missing-schema/validation behavior.

Run: `node --test contracts/scripts/validate-tender.test.mjs contracts/scripts/validate-site.test.mjs contracts/scripts/validate-contracts-phase.test.mjs contracts/scripts/validate-phase-integration.test.mjs`.
Expected: FAIL on the new cases because the schemas/validators do not yet enforce them.

- [ ] **Step 3: Extend the OpenAPI and fixture schemas** with version references and explicit fields for tender-scoped configuration, BOQ line IDs/quantities/rates, alternatives, separate assessments, approval path, bid current-version, clarification correlation/quarantine, CV evidence references, Site commencement, and the exact awarded bid/team references carried into the Contracts contract record. A score is valid only when its assessor, evidence, bid version and package version all match the scored record.
- [ ] **Step 4: Add alternative award-option contract cases** proving a compliant alternative can be separately recommended and selected, and the linked immutable base bid/scope/value remains addressable and byte-for-byte unchanged.
- [ ] **Step 5: Extend validators and synthetic fixtures** to prove the acceptance and rejection cases; ensure fixture inventory and route/operation references remain consistent.
- [ ] **Step 6: Re-run focused contract tests.**

Run: `node --test contracts/scripts/validate-tender.test.mjs contracts/scripts/validate-site.test.mjs contracts/scripts/validate-contracts-phase.test.mjs contracts/scripts/validate-phase-integration.test.mjs`.
Expected: PASS; no real email/provider fixtures or personal data.

---

### Task 2: Implement versioned evaluation, BOQ pricing, alternatives and approval path

**Current scope override:** Implement only technical criteria configuration/evaluation and other independent nonfinancial behavior. All BOQ pricing, financial scoring, price comparison, recommendation, award, LOA, and award-authority runtime steps below are deferred and must not produce price-bearing schemas, fixtures, routes, commands, or database fields in Tender. Treat the detailed price/award steps in this task as superseded by the Owner scope update above.

**Precondition:** Seaf has approved this exact implementation plan.

**Files:**
- Create: `apps/api/database/migrations/2026_10_29_090000_create_tender_evaluation_configuration_tables.php`
- Create: `apps/api/database/migrations/2026_10_29_091000_create_tender_bid_evaluation_tables.php`
- Create: `apps/api/app/Modules/Tender/Repositories/Contracts/TenderEvaluationRepository.php`
- Create: `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderEvaluationRepository.php`
- Create: `apps/api/app/Modules/Tender/Services/ConfigureTenderEvaluation.php`
- Create: `apps/api/app/Modules/Tender/Services/RecordTenderBidEvaluation.php`
- Create: `apps/api/app/Modules/Tender/Services/RecordTenderCommitteeRecommendation.php`
- Modify: `apps/api/app/Modules/Tender/Services/SubmitSealedTenderBid.php`
- Modify: `apps/api/app/Modules/Tender/Providers/TenderServiceProvider.php`
- Modify: `apps/api/routes/api.php`
- Modify: `apps/api/tests/Feature/Tender/TenderServiceAuthorizationTest.php` only if the existing route/service authorization matrix is the established test location; otherwise add focused test files below.
- Test: `apps/api/tests/Feature/Tender/TenderEvaluationConfigurationTest.php`
- Test: `apps/api/tests/Feature/Tender/TenderBidEvaluationTest.php`
- Test: `apps/api/tests/Feature/Tender/TenderAwardAuthorityTest.php`

**Interfaces:**
- Consumes: Task 1 contracts; `TenderPackagePublicationService::publish(User $user, string $projectId, array $input): array`; `SubmitSealedTenderBid::execute(User $user, string $tenderId, array $input): array`; existing scoped authorization, audit, transaction and outbox services.
- Produces: `ConfigureTenderEvaluation::execute(User $user, string $tenderId, string $commandId, array $input): array`; `RecordTenderBidEvaluation::execute(User $user, string $tenderId, string $commandId, array $input): array`; `RecordTenderCommitteeRecommendation::execute(User $user, string $tenderId, string $commandId, array $input): array`; `ApproveTenderAward::execute(User $user, string $tenderId, string $commandId, array $input): array` using the versioned configured authority path.

- [ ] **Step 1: Write failing API feature tests** for published criteria/weights, preliminary Pass/Fail retention, separate technical and financial scores, per-criterion assessor/evidence/exact bid-version/package-version attribution (including missing and mismatched references), exact BOQ version, fixed quantities, immutable base and alternative prices, separate recommendation and selection of a compliant alternative, project-scoped access, idempotency, stale-version rejection, committee recommendation, configurable authority and self-approval denial.
- [ ] **Step 2: Run the focused Laravel tests to verify expected failures.**

Run from `apps/api`: `php artisan test tests/Feature/Tender/TenderEvaluationConfigurationTest.php tests/Feature/Tender/TenderBidEvaluationTest.php tests/Feature/Tender/TenderAwardAuthorityTest.php`.
Expected: FAIL because evaluation configuration and runtime paths are missing.

- [ ] **Step 3: Implement versioned evaluation configuration** with separately published technical/financial criteria, numeric score scales, weights, evidence requirements, committee roster and approval authority. Validate configuration before publication; do not add a universal price-plus-score formula.
- [ ] **Step 4: Implement itemized base prices and alternatives** against the pinned BOQ version; verify quantities server-side against the published package and store alternatives separately with Consultant-requested committee compliance review. Recommendation and award selection name a distinct compliant alternative option while preserving the immutable base bid, scope and value.
- [ ] **Step 5: Implement scoped assessment and recommendation/approval services** with exact version references, rationale, authorization, idempotency, self-approval denial and transactionally persisted audit/outbox records.
- [ ] **Step 6: Register bindings/routes and run the focused tests.**

Run: `php artisan test tests/Feature/Tender/TenderEvaluationConfigurationTest.php tests/Feature/Tender/TenderBidEvaluationTest.php tests/Feature/Tender/TenderAwardAuthorityTest.php`.
Expected: PASS with MySQL-backed migrations and no state leakage on rejected commands.

---

### Task 3: Support criteria addenda, bid revisions and optional deadline extension

**Files:**
- Create: `apps/api/database/migrations/2026_10_29_092000_create_tender_bid_revision_tables.php` (use existing addendum storage where this preserves its current append-only contract).
- Modify: `apps/api/app/Modules/Tender/Services/TenderAddendumService.php`
- Modify: `apps/api/app/Modules/Tender/Repositories/Contracts/TenderAddendumRepository.php`
- Modify: `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderAddendumRepository.php`
- Create: `apps/api/app/Modules/Tender/Services/ReviseSealedTenderBid.php`
- Modify: `apps/api/app/Modules/Tender/Providers/TenderServiceProvider.php`
- Modify: `apps/api/routes/api.php`
- Test: `apps/api/tests/Feature/Tender/TenderAddendumBidRevisionTest.php`
- Test: `apps/api/tests/Feature/Tender/TenderBidRevisionConcurrencyTest.php`

**Interfaces:**
- Consumes: Task 1 addendum/revision schemas; Task 2 versioned criteria/bid records; `TenderAddendumService::publish(User $user, string $tenderId, array $input): array`; `TenderAddendumService::acknowledge(User $user, string $tenderId, int $number, array $input): array`.
- Produces: `AmendTenderEvaluationCriteria::execute(User $user, string $tenderId, string $commandId, array $input): array`; `ReviseSealedTenderBid::execute(User $user, string $tenderId, string $commandId, array $input): array`; `ExtendTenderDeadline::execute(User $user, string $tenderId, string $commandId, array $input): array`.

- [x] **Step 1: Write failing tests** for per-tender amendment-disabled/enabled behavior, versioned criteria addendum, notification audience, bidder acknowledgement, allowed pre-close resubmission, current bid pointer, stale/late revision rejection, optional deadline extension and concurrent close/revision attempts.
- [x] **Step 2: Run the focused tests to verify expected failures.** The amendment endpoint test first returned 404 before route/controller wiring.

Run from `apps/api`: `php artisan test tests/Feature/Tender/TenderAddendumBidRevisionTest.php tests/Feature/Tender/TenderBidRevisionConcurrencyTest.php`.
Expected: FAIL because current addenda do not revise criteria/deadlines or store bid revisions.

- [x] **Step 3: Implement criteria addenda and deadline history** while preserving the original package/criteria versions and recording the authoritative current cutoff.
- [x] **Step 4: Implement bid revision as an append-only version**; set the latest valid accepted revision before the current close as current, only after required addendum acknowledgements, and never overwrite prior evidence.
- [x] **Step 5: Run concurrency tests against MySQL** using the repository's test database setup; prove a deadline race cannot admit a late revision or lose an accepted version.

Run: `php artisan test tests/Feature/Tender/TenderAddendumBidRevisionTest.php tests/Feature/Tender/TenderBidRevisionConcurrencyTest.php`.
Expected: PASS on MySQL; explicitly do not substitute SQLite for lock/concurrency evidence.

**Task 3 checkpoint (reconciled 2026-10-30):** Task 3's focused implementation evidence is verified: addendum/revision suite (8 tests, 42 assertions), MySQL concurrency suite (2 tests, 12 assertions), acknowledgement-focused test (1 test, 9 assertions), and cutoff/extension/revision group (4 tests, 22 assertions) passed. Keep Task 3 pending Owner review before marking it Done. These are focused checks; full API and broader phase checks remain incomplete. Financial envelope opening, BOQ prices, and financial assessment remain deferred; public financial schema and financial-criteria configuration scope require an Owner decision.

---

### Task 4: Implement bidder-specific clarification requests and safe email reply correlation

**Precondition:** Seaf has approved this exact implementation plan.

**Files:**
- Create: `apps/api/database/migrations/2026_10_29_093000_create_tender_bidder_clarification_tables.php` (keep bidder-initiated Q&A semantics distinct).
- Create: `apps/api/app/Modules/Tender/Services/CreateTenderCommitteeClarificationRequest.php`
- Create: `apps/api/app/Modules/Tender/Services/IngestTenderClarificationEmailReply.php`
- Create: `apps/api/app/Modules/Tender/Repositories/Contracts/TenderBidderClarificationRepository.php`
- Create: `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderBidderClarificationRepository.php`
- Create: `apps/api/app/Modules/Tender/Contracts/TenderClarificationEmailGateway.php`
- Create: `apps/api/app/Modules/Tender/Services/OutboxTenderClarificationEmailGateway.php`
- Modify: `apps/api/app/Modules/Tender/Providers/TenderServiceProvider.php`
- Modify: `apps/api/routes/api.php`
- Test: `apps/api/tests/Feature/Tender/TenderBidderClarificationTest.php`
- Test: `apps/api/tests/Feature/Tender/TenderClarificationEmailDispatchTest.php` (fake transport only)
- Test: `apps/api/tests/Feature/Tender/TenderClarificationEmailCorrelationTest.php`

**Interfaces:**
- Consumes: Task 1 clarification schemas; existing bidder-initiated `TenderClarificationService::ask/answer/read`; existing `WorkflowOutboxEventBus` and scoped controlled-evidence service.
- Produces: `CreateTenderCommitteeClarificationRequest::execute(User $user, string $tenderId, string $bidId, string $commandId, array $input): array`; `IngestTenderClarificationEmailReply::execute(string $providerMessageId, string $senderAddress, string $correlationToken, array $payload): array`; `TenderClarificationEmailGateway::queue(TenderClarificationMessage $message): void`.

- [ ] **Step 1: Write failing tests** for manually selected bidder only, explicit recipient/content confirmation, no dispatch before confirmation, exactly one fake-transport dispatch after confirmation to the confirmed recipient with confirmed content/correlation, no live provider/network invocation, optional request deadline, portal reply, unique token plus authorized sender match, duplicate provider message, mismatched/ambiguous sender, unknown token quarantine, scoped attachments and common-requirement response routing to addendum.
- [ ] **Step 2: Run focused tests to verify the expected failures.**

Run from `apps/api`: `php artisan test tests/Feature/Tender/TenderBidderClarificationTest.php tests/Feature/Tender/TenderClarificationEmailDispatchTest.php tests/Feature/Tender/TenderClarificationEmailCorrelationTest.php`.
Expected: FAIL because there is no committee-initiated clarification or email correlation/quarantine flow.

- [ ] **Step 3: Implement request creation as a user-confirmed command** that targets one eligible bidder and records recipient, reviewed content, actor, tender/bid version, optional response deadline and scoped evidence references.
- [ ] **Step 4: Dispatch only after the user-confirmed send command** through the provider-neutral gateway; bind the dispatch acceptance test to an injected fake transport that records recipient/content/correlation and assert no call occurs before confirmation. Do not configure, invoke or contact any live provider.
- [ ] **Step 5: Implement idempotent inbound association** requiring unique request correlation and independently verified authorized bidder identity; quarantine unknown, mismatched and ambiguous replies. The inbound email route is currently removed. The internal controller accepts caller-supplied sender identity and is unsafe to expose until sender identity is verified through a trusted ingress boundary.
- [ ] **Step 6: Run focused tests and verify no network transport is invoked.**

Run: `php artisan test tests/Feature/Tender/TenderBidderClarificationTest.php tests/Feature/Tender/TenderClarificationEmailDispatchTest.php tests/Feature/Tender/TenderClarificationEmailCorrelationTest.php`.
Expected: PASS; fake transport proves dispatch after explicit confirmation, with no live provider/network call.

---

### Task 5: Capture bid team CVs and implement Site approval/commencement gate

**Files:**
- Create: `apps/api/database/migrations/2026_10_29_094000_create_tender_bid_team_tables.php`
- Create: `apps/api/database/migrations/2026_10_29_095000_create_site_team_approval_tables.php`
- Modify: `apps/api/app/Modules/Tender/Services/SubmitSealedTenderBid.php`
- Modify: `apps/api/app/Modules/Tender/Providers/TenderServiceProvider.php`
- Create: `apps/api/app/Modules/Site/Services/RequestSiteTeamMemberChange.php`
- Create: `apps/api/app/Modules/Site/Services/ReviewSiteTeamMemberChange.php`
- Create: `apps/api/app/Modules/Site/Services/RecordSiteTeamMemberCommencement.php`
- Create: `apps/api/app/Modules/Site/Repositories/Contracts/SiteTeamApprovalRepository.php`
- Create: `apps/api/app/Modules/Site/Repositories/Eloquent/EloquentSiteTeamApprovalRepository.php`
- Modify: `apps/api/app/Modules/Site/Providers/SiteServiceProvider.php`
- Modify: `apps/api/routes/api.php`
- Test: `apps/api/tests/Feature/Tender/TenderBidTeamEvidenceTest.php`
- Test: `apps/api/tests/Feature/Site/SiteTeamApprovalTest.php`

**Interfaces:**
- Consumes: Task 1 bid-team/Site schemas; Task 2 sealed bid and award handoff versions; `UploadScopedEvidenceFileVersion::handle(ScopedFileUpload $command): FileVersionUploadOutcome`; existing Site authorization, audit, transaction and outbox patterns.
- Produces: `SubmitSealedTenderBid::execute(User $user, string $tenderId, array $input): array` persists named team/CV references; `RequestSiteTeamMemberChange::execute(User $user, string $contractId, string $commandId, array $input): array`; `ReviewSiteTeamMemberChange::execute(User $user, string $contractId, string $changeId, string $commandId, array $input): array`; `RecordSiteTeamMemberCommencement::execute(User $user, string $contractId, string $memberId, string $commandId, array $input): array`.

- [ ] **Step 1: Write failing API tests** for CV file scope/version, named bid members, accepted-team handoff, replacement/addition request, Consultant approve/reject, stale approval, unauthorized actors, denied commencement before approval and successful commencement referencing exact current approval.
- [ ] **Step 2: Run focused tests to verify expected failures.**

Run from `apps/api`: `php artisan test tests/Feature/Tender/TenderBidTeamEvidenceTest.php tests/Feature/Site/SiteTeamApprovalTest.php`.
Expected: FAIL because named team and Site approval/commencement APIs do not exist.

- [ ] **Step 3: Implement Tender bid-team evidence** using record-scoped controlled-evidence upload and exact bid-version references; never expose CVs outside tender/company scope.
- [ ] **Step 4: Implement Site team-change request and Consultant review** as append-only approval records; only approved person/version may be used.
- [ ] **Step 5: Implement the Site commencement command** so no person can commence absent a current Consultant approval for the exact contract/team member/version; persist a denial reason without a commencement mutation.
- [ ] **Step 6: Run focused tests and ensure no generic evidence route or unscoped CV access was added.**

Run: `php artisan test tests/Feature/Tender/TenderBidTeamEvidenceTest.php tests/Feature/Site/SiteTeamApprovalTest.php`.
Expected: PASS with scoped evidence reads and no-start enforcement.

---

### Task 6: Integrate, validate contracts/routes and verify the complete API slice

**Precondition:** Seaf has approved this exact implementation plan; Tasks 1–5 are complete in order.

**Files:**
- Modify: `apps/api/tests/Feature/Foundation/ApiRouteOpenApiInventoryTest.php`
- Modify: `contracts/README.md` if focused validator commands change.
- Update: `specs/111-tender-review-award/tasks.md` with current evidence and unresolved provider/contract decisions.

**Interfaces:**
- Consumes: completed APIs/contracts from Tasks 1–5.
- Produces: evidence that each acceptance scenario in `specs/111-tender-review-award/spec.md` is covered by contract and MySQL-backed feature tests, including exact Tender → Contracts awarded bid/team references, compliant alternative recommendation and selection without base mutation, per-criterion assessor/evidence/version attribution, and fake email dispatch after explicit confirmation.

- [ ] **Step 1: Add route/OpenAPI inventory assertions** for every new Tender/Site command and prevent undocumented or unimplemented operations.
- [ ] **Step 2: Run focused contract validators and OpenAPI lint.**

Run from repository root: `node --test contracts/scripts/validate-tender.test.mjs contracts/scripts/validate-site.test.mjs`, `npm run validate --prefix contracts`, and `npm run lint:openapi --prefix contracts`.
Expected: all pass; every new command has a schema, example and validator case.

- [ ] **Step 3: Run the focused Tender, Contracts handoff, and Site API tests on MySQL/Redis**, then the complete API suite. Include `TenderCriterionScoreAttributionTest`, the alternative award-option assertions in `TenderBidEvaluationTest`, `TenderContractsAwardHandoffTest`, and `TenderClarificationEmailDispatchTest` (or the established equivalent files if discovered during implementation).

Run from `apps/api`: focused `php artisan test` files for Tender evaluation/addenda/clarifications/team and Site team tests; then `composer test`, `composer run format:check`, and `composer run analyse`.
Expected: focused and full tests pass, Pint is clean, PHPStan reports zero errors; disclose existing unrelated failures without changing unrelated code.

- [ ] **Step 4: Run repository-wide contract validation and `git diff --check`; verify no live provider, outbound email transport, UI/auth change, staging or production effect is present.**

Run: `npm run validate --prefix contracts`, `git diff --check`.
Expected: validator passes or pre-existing failures are explicitly identified; diff is whitespace-clean; no real network/email operations are invoked.

**Task 6 checkpoint (reconciled 2026-10-30):** Task 6 is partial. Focused API checks passed (24 tests, 215 assertions); focused contracts/routes checks passed (74 tests, 0 failures); Tender validation, OpenAPI lint, and `git diff --check` passed. OpenAPI lint reported three warnings, including `alternative_id`/`alternative_version`. Full API, repository-wide contracts, and broader phase checks are incomplete. The inbound email route has been removed; the internal controller trusts caller-supplied sender identity and remains unsafe to expose. The Tender-to-Contracts award handoff runtime is absent/gated. Financial envelope opening, BOQ prices, and financial assessment remain deferred, with public financial schemas and financial-criteria configuration API awaiting Owner scope decision. Do not claim a full test pass, mark Task 6 complete, or update PL-01 accepted-artifact pins on this evidence.

## Execution order

Task 0 is complete. Seaf's approval of this exact plan is required before implementation begins. Then run Tasks 1–6 in order: contracts first; evaluation core; addenda/revisions; clarifications; Tender/Site team; final integration. Each code task uses test-first development and a separate worker review before moving to the next dependent task. Do not edit TEN-01 v1.

## Owner review gate

This plan does not authorize live email delivery or production-like award/contract effects. Before implementation begins, Seaf must approve this exact plan and the execution must use the repository-required worker/reviewer workflow.
