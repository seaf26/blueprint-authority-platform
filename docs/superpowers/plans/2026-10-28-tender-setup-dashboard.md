# Tender setup dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Connect Tender catalog and criteria setup to the dashboard through the existing protected API.

**Architecture:** Keep authorization in the API and the opaque session in the Next.js server boundary. Add typed dashboard-data/BFF adapters and same-origin routes, then render a small shared-component page that only displays live API responses.

**Tech Stack:** Next.js 16, React, TypeScript, existing dashboard components, Node tests, Laravel API.

**Spec:** `specs/090-tender-setup-dashboard/spec.md`

## Global Constraints

- MySQL is authoritative.
- No invented catalog or criteria values, scores, thresholds, or Project directory.
- Platform Tender setup permission is catalog/criteria-only; all API authorization remains authoritative.
- Mutations require server-held credentials, trusted origin, CSRF, strict request fields, and idempotency keys.
- Use the existing dashboard theme and shared components; do not mark workflow acceptance complete.

## Review Focus

- Wrong Project + Work Field responses must be rejected if the API returns mismatched identifiers.
- Missing or malformed JSON must not become a blank or fabricated criteria document.
- Unauthorized users must see an access-denied state and no mutation controls.
- Stale/retried writes must use a new command identifier per distinct user submission and reuse it only for the same retry.
- Invalid UUIDs must be rejected before calling the API.

---

### Task 1: Typed setup API adapters

**Files:**
- Modify: `apps/web/src/server/auth/dashboard-data.mjs`
- Modify: `apps/web/src/server/auth/dashboard-data.d.mts`
- Modify: `apps/web/src/server/auth/bff.ts`
- Test: `apps/web/scripts/dashboard-data.test.mjs`

**Interfaces:**
- Produces typed loaders and commands for work-field catalog, criteria history, and criteria create/activate/update operations.
- All functions preserve `unauthenticated`, `denied`, `invalid`, `conflict`, and `unavailable` outcomes.

- [x] Add tests for parsing active/inactive catalog records and rejecting malformed data.
- [x] Add tests for exact Project + Work Field criteria history and mismatched-pair rejection.
- [x] Add tests for commands sending exact payloads and idempotency keys.
- [x] Run `node --test scripts/dashboard-data.test.mjs` and confirm new cases fail because adapters are absent.
- [x] Implement the minimal typed adapters and run the tests again.

### Task 2: BFF route boundaries

**Files:**
- Create: `apps/web/src/app/api/tender-setup/work-fields/route.ts`
- Create: `apps/web/src/app/api/tender-setup/work-fields/[workFieldId]/route.ts`
- Create: `apps/web/src/app/api/tender-setup/projects/[projectId]/work-fields/[workFieldId]/criteria-versions/route.ts`
- Create: `apps/web/src/app/api/tender-setup/projects/[projectId]/work-fields/[workFieldId]/criteria-active-version/route.ts`
- Test: `apps/web/scripts/tender-setup-dashboard-routes.test.mjs`

**Interfaces:**
- Routes accept no account, company, role, actor, permission, or storage locator fields.
- Mutating routes require trusted origin, valid CSRF, JSON content type, an allowlisted body, and an idempotency header.

- [x] Add tests for CSRF/origin denial, malformed identifiers, unknown body keys, and current API permission denial mapping.
- [x] Run the route test and confirm it fails because the routes are absent.
- [x] Implement thin handlers and rerun route tests.

### Task 3: Protected operator page

**Files:**
- Create: `apps/web/src/app/(main)/dashboard/tenders/setup/page.tsx`
- Create: `apps/web/src/app/(main)/dashboard/tenders/setup/tender-setup-workspace.tsx`
- Modify: `apps/web/src/navigation/sidebar/sidebar-items.ts`
- Test: `apps/web/scripts/tender-setup-dashboard-page.test.mjs`

**Interfaces:**
- Page loads catalog on the server using the opaque session handle.
- Client forms call only the BFF routes and display API results; Project UUID is entered explicitly.

- [x] Add checks for protected access states, actual BFF routes, and no fixture/sample fallback.
- [x] Run checks and confirm the page is absent.
- [x] Implement catalog and criteria controls using existing Card, Input, Button, and Textarea components.
- [x] Verify Biome, typecheck, production build, and `git diff --check`.

### Task 4: Evidence record

**Files:**
- Modify: `specs/090-tender-setup-dashboard/tasks.md`
- Modify: `specs/090-tender-setup-dashboard/verification.md`

- [x] Record exact command results and preserve owner story/gate acceptance as open.
