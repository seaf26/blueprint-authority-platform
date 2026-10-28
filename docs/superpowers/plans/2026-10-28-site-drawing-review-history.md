# Site Drawing Review History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Preserve exact Consultant decisions and Contractor revisions for one Contract shop-drawing series so future Penalties checks can count rejection facts without inventing charges.

**Architecture:** Site remains the source owner. MySQL stores append-only review decisions and an exact revision chain; current Site source and authority checks remain in the command transaction. The API and OpenAPI expose the recordable outcomes; no Penalties or Payments side effect is added.

**Tech Stack:** Laravel 13, PHP 8.3, MySQL 8, PHPUnit, OpenAPI 3.1, Node 24 contract scripts.

**Spec:** `specs/091-site-drawing-review-history/spec.md`

## Global Constraints

- MySQL is authoritative; do not use SQLite.
- Do not write another module's tables or import foreign module internal models.
- Current actor scope, appointment, duty separation, exact Design version, exact FileVersion, idempotency and transactional audit/outbox rules remain enforced.
- Only `approved-for-field` makes a drawing eligible for Site work.
- No penalty amount or payment effect is created; a signed penalty rule and calculation contract remain open.
- Keep user acceptance open; after required checks pass, commit and push the feature branch for traceability. Do not merge or deploy.

## Review Focus

- Cross-Contract or different-discipline revision attempts must fail without writing.
- Rejected or revise-and-resubmit revisions must never enter the field-eligible source list.
- A submitted or approved revision cannot be forked through stale concurrent writes.
- Exact retry replays the original outcome; changed intent with the same command ID conflicts.
- Existing Site tests/fixtures must not acquire invented penalty settings or decision defaults.

---

### Task 1: Pin exact negative review and revision behavior

**Files:**
- Modify: `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` (existing end-to-end Site drawing tests and MySQL fixtures)
- Modify: `specs/091-site-drawing-review-history/tasks.md`

**Steps:**
1. Add a MySQL test that sends `rejected` with an exact submitted target and reason; assert immutable decision history, non-eligible drawing state, one audit/outbox/receipt, and no financial records.
2. Run the focused test on a disposable MySQL schema and confirm the expected failure is a missing/unsupported review outcome.
3. Add a `revise-and-resubmit` exact-parent test and a stale, cross-contract, duplicate-child, and approved-parent denial test; confirm RED.

### Task 2: Implement Site-owned revision and decision history

**Files:**
- Create: `apps/api/database/migrations/*_add_site_drawing_revision_series.php`
- Create: `apps/api/database/migrations/*_create_site_contractor_drawing_reviews.php`
- Modify: `apps/api/app/Modules/Site/DTOs/SiteContractorDrawingSnapshot.php`
- Modify: `apps/api/app/Modules/Site/Repositories/Contracts/SiteContractorDrawingRepository.php`
- Modify: `apps/api/app/Modules/Site/Repositories/Eloquent/EloquentSiteContractorDrawingRepository.php`
- Modify: `apps/api/app/Modules/Site/Services/SubmitSiteContractorDrawing.php`
- Modify: `apps/api/app/Modules/Site/Services/ApproveSiteContractorDrawing.php`
- Modify: `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`.

**Steps:**
1. Add exact parent/series validation in RED tests before implementation.
2. Store a stable first-revision series ID and immutable per-review decision rows with scoped uniqueness.
3. Require exact previous negative decision for the next submission; lock the source and reject a second child.
4. Store review decision, audit, outbox and receipt in one transaction; preserve existing source/evidence checks and replay semantics.
5. Run focused MySQL tests; correct implementation until GREEN; run affected inspection-source regressions.

### Task 3: Publish and validate the Site contract

**Files:**
- Modify: `contracts/openapi/phases/site.yaml`
- Modify: `contracts/openapi/v1.yaml` only if the established aggregate requires the new operations.
- Modify: `contracts/fixtures/site.fixture.json`
- Modify: `contracts/scripts/validate-site.mjs` and focused tests.

**Steps:**
1. Add closed request/response schemas for outcomes and exact parent links; reject financial/penalty fields.
2. Add fixture cases for negative decision history and exact next revision.
3. Run focused Site contract tests, Site validator, aggregate integration validator and Redocly.

### Task 4: Verify, document, and checkpoint locally

**Files:**
- Modify: `specs/091-site-drawing-review-history/tasks.md`
- Modify: `specs/091-site-drawing-review-history/verification.md`

**Steps:**
1. Run fresh isolated-MySQL focused tests, relevant Site regressions, Pint, PHPStan, contract tests, OpenAPI lint and `git diff --check`.
2. Record exact command outputs, temporary schema cleanup, failures and open Penalties/legal dependencies.
3. Commit and push the verified feature branch; keep the original checkout untouched and leave Owner acceptance open.
