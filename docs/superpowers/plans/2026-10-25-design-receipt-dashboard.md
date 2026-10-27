# Design Receipt Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect BA-D05 receipt and reviewer assignment to a real, project-scoped Dashboard flow.

**Architecture:** Design owns sent-package inbox reads and receipt commands; Identity & Access supplies current eligible Owner reviewer accounts through a narrow public service. The Next.js server-only BFF carries the authenticated session to those APIs, and the Dashboard uses the existing shell.

**Tech Stack:** Laravel, MySQL-authoritative repositories, Passport bearer API, Next.js 16 server components/BFF, TypeScript, Node test runner, OpenAPI.

**Spec:** `specs/046-design-receipt-dashboard/brief.md`

## Global Constraints

- Recheck current project/company grants at each API request and again when committing receipt.
- Effective access includes `effective_from` and excludes `effective_until`.
- Separation-of-duties denial overrides combined grants; a controller cannot assign themself as reviewer.
- MySQL remains authoritative. No cross-module writes; Identity is read through a public service.
- Never expose object versions, checksums, URLs, or storage locators from controlled evidence.
- Review SLA duration/calendar remain unresolved; do not compute review age, due or overdue.
- Keep the Dashboard local; no commit, push, merge, deployment, or real external calls.

## Review Focus

- Expired or revoked reviewer grant: must not appear in the picker; add Identity/API test.
- Wrong owner company or wrong project: must not appear or be actionable; add API tests.
- Combined controller/reviewer roles: actor cannot appear in or self-assign to reviewer list; add API test.
- Malformed or cross-project BFF response: must be rejected; add Node test.
- CSRF/origin failure or expired session: command must not call the API; add route/data tests.

### Task 1: Identity eligible-account query and Design read APIs

**Files:**
- Modify: `apps/api/app/Modules/IdentityAccess/Repositories/Contracts/ScopedAccessGrantRepository.php`
- Modify: `apps/api/app/Modules/IdentityAccess/Repositories/Eloquent/EloquentScopedAccessGrantRepository.php`
- Modify: `apps/api/app/Modules/IdentityAccess/Services/CurrentCustomerAuthority.php`
- Modify: `apps/api/app/Modules/Design/Repositories/Contracts/DesignTransmittalRepository.php`
- Modify: `apps/api/app/Modules/Design/Repositories/Eloquent/EloquentDesignTransmittalRepository.php`
- Modify: `apps/api/app/Modules/Design/Services/DesignTransmittalService.php`
- Create: receipt-inbox and reviewer-list controllers under `apps/api/app/Modules/Design/Http/Controllers/`
- Modify: `apps/api/routes/api.php`
- Test: `apps/api/tests/Feature/Design/DesignTransmittalTest.php`

**Interfaces:**
- Identity repository returns candidate account IDs for active project-scoped grants matching company, role, permission, and effective time; Identity service confirms current active account/company and full policy before returning `{id,label}`.
- Design repository returns only sent transmittals without receipts and their pinned revision/evidence references.
- Design service exposes `receiptInbox(User, projectId)` and `eligibleReviewers(User, projectId)`; both require current Owner Document Controller authority.
- New reads: `GET /api/v1/projects/{projectId}/design/transmittals/receipt-inbox` and `GET /api/v1/projects/{projectId}/design/reviewers`.

- [x] Add API tests for authorized inbox/list, current active reviewer filtering, wrong company/project/role, already received exclusion, metadata privacy, and self-assignment denial; run focused test to confirm failures.
- [x] Implement narrow Identity query and Design read services/controllers; revalidate current grants in service and preserve exact versions; run focused test to green.

### Task 2: Public contract and fixtures

**Files:**
- Modify: `contracts/openapi/phases/design.yaml`
- Modify: `contracts/openapi/v1.yaml`
- Modify: `contracts/schemas/design-contracts.schema.json`
- Modify: `contracts/fixtures/design.fixture.json`
- Test: `contracts/scripts/validate-design.mjs`

- [x] Add endpoint schemas/examples and fixture cases, then run the contract validator and OpenAPI linter.

### Task 3: Authenticated server BFF data and command boundary

**Files:**
- Modify: `apps/web/src/server/auth/dashboard-data.mjs`
- Modify: `apps/web/src/server/auth/dashboard-data.d.mts`
- Modify: `apps/web/src/server/auth/bff.ts`
- Create: `apps/web/src/app/api/design/projects/[projectId]/receipt-inbox/route.ts`
- Test: `apps/web/scripts/dashboard-data.test.mjs`

- [x] Add failing tests for strict response allowlists, no-session denial, malformed/cross-project payloads, token refresh, and idempotent receive command request shape.
- [x] Implement API readers plus receive command using the current opaque session, CSRF/origin protection, command ID, and exact business/concurrency versions; run Node tests to green.

### Task 4: Dashboard review queue and receipt form

**Files:**
- Create: `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/review/page.tsx`
- Create: `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/review/receipt-form.tsx`
- Modify: `apps/web/src/app/(main)/dashboard/projects/[projectId]/design/page.tsx`
- Modify: `apps/web/src/navigation/sidebar/sidebar-items.ts` only if required by existing navigation pattern.

- [x] Add an authorized project page with pending receipt packages, eligible reviewer checkboxes, assigned reviewer queue, and explicit loading/error/empty/denied states; retain exact package references and omit SLA/private storage data.
- [x] Run focused Node tests, `npm run test:foundation`, `npm run lint`, `npm run typecheck`, and `npm run build` from `apps/web`.

### Task 5: Verify and record exact result

**Files:**
- Modify: `specs/046-design-receipt-dashboard/verification.md`

- [x] Run focused and full API tests, `composer analyse`, `composer format:check`, contract validation/lint, focused and full web checks, migration smoke if migrations changed, and `git diff --check`.
- [x] Record what is implemented, exact check outputs, known gaps, and that owner review remains pending. Do not mark BA-D05 complete while AC02/AC04 and separate file-view/notification work remain open.
