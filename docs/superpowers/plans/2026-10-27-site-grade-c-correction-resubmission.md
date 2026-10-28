# Site Grade C Correction Resubmission Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let the Contractor submit corrected evidence to the existing immutable Grade C correction follow-up, making that same follow-up claimable again by an eligible Consultant.

**Architecture:** Site keeps the original Grade C decision and original inspection request immutable. A new Site-only command locks the existing correction follow-up, revalidates current source authority, adds a new evidence-pin set owned by the follow-up's next business version, and transitions only that record to `submitted`. The existing queue and claim paths remain the sole Consultant reinspection path.

**Tech Stack:** Laravel, Eloquent query builder, MySQL transactions/triggers, PHPUnit, OpenAPI 3.1, Node 22 contract checks.

**Spec:** `specs/008-site-contracts/tasks.md` (SITE-GRADE-C-CORRECTION-RESUBMISSION-01 brief)

## Global Constraints

- Preserve the original IR and immutable Grade C decision; do not create a new correction IR.
- Resolve current authority, home company, contract, handover, work item, drawing revision and FileVersion provenance server-side.
- Persist Site state, command receipt, audit, outbox and exact Site-owned evidence pins in one MySQL transaction.
- No SLA/default, quantity, NCR, payment, notification delivery, regrade, accepted-evidence-pin change, commit, push, merge or deployment.

## Review Focus

- A Contractor from another company must not resubmit even if they know the follow-up ID.
- A follow-up whose Contract/handover/work-item/drawing source is no longer exact must conflict rather than reopen.
- A supplied FileVersion must be the exact original Contractor evidence for the follow-up's next version, not a mutable or client-pinned storage value.
- The same idempotency key must replay only the identical command and must never duplicate the evidence snapshot or outbox event.
- An audit or outbox failure must roll back the submitted state, receipt, evidence pins and queue visibility.

### Task 1: Correction submission command and Site persistence

**Files:**
- Create: `apps/api/app/Modules/Site/Services/ResubmitGradeCCorrection.php`
- Create: `apps/api/app/Modules/Site/Http/Controllers/ResubmitGradeCCorrectionController.php`
- Create: `apps/api/database/migrations/2026_10_27_130000_create_site_correction_resubmission_tables.php`
- Modify: `apps/api/app/Modules/Site/Repositories/Contracts/SiteInspectionRepository.php`
- Modify: `apps/api/app/Modules/Site/Repositories/Eloquent/EloquentSiteInspectionRepository.php`
- Modify: `apps/api/routes/api.php`
- Test: `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`

**Interfaces:**
- Consumes: existing Grade C correction follow-up in `site_inspection_requests` and Grade C decision linkage.
- Produces: `POST /api/v1/site/inspection-requests/{inspectionRequestId}/commands:resubmit-correction`, command result with the follow-up ref at business version 2.

- [x] Write real-MySQL failing feature tests for allowed correction resubmission, wrong-company/stale-source denial, exact evidence pins, replay/conflict, Consultant queue/claim, and audit/outbox rollback.
- [x] Run the focused tests and confirm the route fails with the expected missing-route response.
- [x] Add the minimal Site-owned receipt/evidence tables, exact repository operations, controller validation, and transactional service.
- [x] Run the focused tests and confirm the full allowed/denied sequence passes.

### Task 2: Public contract and task evidence

**Files:**
- Modify: `contracts/openapi/phases/site.yaml`
- Modify: `contracts/openapi/v1.yaml`
- Modify: `specs/008-site-contracts/tasks.md`
- Modify: `specs/008-site-contracts/verification.md`

**Interfaces:**
- Consumes: the Route from Task 1.
- Produces: strict public body that contains only target/version, Contract ID and FileVersion IDs; no client authority, role, grant, company or storage pins.

- [x] Add OpenAPI route/component definitions and route it through the aggregate entrypoint.
- [x] Record the source-derived follow-up model and exact verification outcomes without marking a story complete.

### Task 3: Verification

- [x] Run focused MySQL regression, full API suite if feasible, Pint, PHPStan, Node 22 Site fixture/validator/OpenAPI checks, and `git diff --check`.
- [x] Stop test workers/processes and report exact outcomes plus remaining owner review.
