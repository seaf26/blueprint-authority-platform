# Tender Clarification Inbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let only a Tender question's requester or the currently appointed Project Director view the relevant clarification inbox, and let the Director answer a submitted question through the existing versioned command.

**Architecture:** Add a read-only Tender service/repository query whose policy mirrors the current question-read and answer authorities. Surface it through the existing Laravel API, shared OpenAPI contract, session-bound BFF, and the adopted dashboard shell. The existing transactional answer command, audit record, and outbox event remain authoritative; no new legal, pricing, signature, or addendum effects are added.

**Tech Stack:** Laravel/PHP 8, MySQL integration tests, OpenAPI 3.1, Next.js (Node 22), TypeScript, existing BFF/session helpers.

**Spec:** `specs/006-tender-contracts/spec.md` and the existing Tender clarification API contracts.

## Global Constraints

- MySQL is authoritative; use synthetic data only.
- Preserve current scope, qualification, separation-of-duties, exact-version, idempotency, audit, and outbox rules.
- The browser receives no bearer token, storage key, checksum, financial value, or legal/signature effect.
- Do not alter the adopted dashboard design or accepted evidence pins.
- No commit, push, merge, deployment, provider activation, or story completion.

## Review Focus

- A contractor can see only its own question records, never another contractor's question.
- A revoked or unappointed consultant is concealed rather than receiving an inbox.
- A director can act only on an unanswered record with the exact current record and business versions.
- The BFF rejects untrusted origin, absent CSRF, malformed input, and forged fields before forwarding a mutation.
- A scope-change response remains a response only; an Owner still must issue a numbered addendum separately.

---

### Task 1: Scoped API clarification inbox

**Files:**
- Create: `apps/api/app/Modules/Tender/Repositories/Contracts/TenderClarificationRepository.php`
- Create: `apps/api/app/Modules/Tender/Repositories/Eloquent/EloquentTenderClarificationRepository.php`
- Create: `apps/api/app/Modules/Tender/Services/ListTenderClarifications.php`
- Create: `apps/api/app/Modules/Tender/Http/Controllers/ListTenderClarificationsController.php`
- Modify: `apps/api/app/Modules/Tender/Providers/TenderServiceProvider.php`
- Modify: `apps/api/routes/api.php`
- Modify: `contracts/openapi/phases/tender.yaml`
- Modify: `contracts/openapi/v1.yaml` only if phase bundling requires it
- Test: `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php`

**Interfaces:**
- Consumes: existing `tender.clarification.answer` scoped grant and Design appointment policy.
- Produces: `GET /api/v1/tenders/{tenderId}/clarifications`, returning only `id`, exact source version ID, question text, status, record/business versions, timestamps, and response summary.

- [ ] Write API tests proving requester-only visibility, appointed Director visibility, and concealment after authority is removed.
- [ ] Run the focused test and verify it fails because the route is missing.
- [ ] Implement the scoped repository, service, thin controller, route, and OpenAPI operation with no private file metadata.
- [ ] Run the focused test and verify it passes.

### Task 2: Dashboard inbox and answer command

**Files:**
- Modify: `apps/web/src/server/auth/dashboard-data.mjs`
- Modify: `apps/web/src/server/auth/dashboard-data.d.mts`
- Modify: `apps/web/src/server/auth/bff.ts`
- Create: `apps/web/src/app/api/tenders/[tenderId]/clarifications/[clarificationId]/answer/route.ts`
- Create: `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/clarifications/page.tsx`
- Create: `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/clarifications/clarification-inbox.tsx`
- Modify: `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/page.tsx`
- Test: `apps/web/scripts/dashboard-data.test.mjs`
- Test: `apps/web/scripts/bff-session.test.mjs`

**Interfaces:**
- Consumes: Task 1 read response and existing `POST /api/v1/tenders/{tenderId}/clarifications/{clarificationId}/commands:answer`.
- Produces: a session-bound inbox page and same-origin answer route that forwards exact versions and an idempotency key.

- [ ] Write BFF tests for private list parsing and answer-route rejection of missing CSRF/invalid fields.
- [ ] Run targeted tests and verify the missing adapter/route causes the expected failure.
- [ ] Implement the adapters, typed shapes, protected route, and shell-consistent inbox/action component.
- [ ] Run targeted tests and verify they pass.

### Task 3: Evidence and verification record

**Files:**
- Modify: `specs/006-tender-contracts/tasks.md`
- Modify: `specs/006-tender-contracts/verification.md`

- [ ] Run the Tender feature test, relevant web tests, contract validation/lint, Pint, PHPStan, web lint/typecheck/build, and inspect the diff.
- [ ] Record exact command output, unchanged accepted-pin failures if any, and the next dependency without marking a story Done.
