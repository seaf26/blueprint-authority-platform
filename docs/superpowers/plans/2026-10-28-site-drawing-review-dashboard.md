# Site Drawing Review Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expose the accepted Site drawing decision and exact-parent resubmission commands through the existing dashboard and BFF without changing API authority.

**Architecture:** The existing Site options read adds a narrowly scoped negative-review projection after checking the same Contractor company, current contract/handover, and `site.drawing.submit` grant that already gates drawing submission. The two client cards continue to use same-origin routes. The BFF validates an exact allowlisted body, then the typed server adapter forwards it to the existing Site endpoints. The UI keeps command IDs stable for retries and renders state based only on BFF responses.

**Tech Stack:** Next.js App Router, TypeScript, React, existing shadcn dashboard primitives, Node test runner.

**Spec:** `specs/092-site-drawing-review-dashboard/spec.md`

## Global Constraints

- Reuse existing Site card, button, input, select, textarea, status, BFF, and theme patterns; do not alter `src/components/ui/`.
- The browser must not call the API directly or supply authority/storage metadata.
- Review decisions are exactly `approved-for-field`, `rejected`, and `revise-and-resubmit`; reasons are required and at most 10,000 characters.
- A parent ref is optional at this boundary, but when present originates from the scoped options response and is exactly a `site-contractor-drawing-review` reference with a UUID and business version `1`.
- Node 22+ is required for full Next checks; do not present Node 20 outcomes as final web build evidence.

## Review Focus

- A decision value outside the three-value contract is rejected at the BFF before server-client invocation.
- A stale, cross-company, approved, or unmatched-discipline review never appears in the Contractor options response.
- A retry retains the same command ID for the same drawing and decision.
- Access loss and stale source responses do not show a committed success state.
- Form payloads never expose storage, company, role, or actor fields.

---

### Task 1: Expose scoped eligible revision parents

**Files:**
- Modify: `apps/api/app/Modules/Site/Services/SiteContractorDrawingOptions.php`
- Modify: `apps/api/app/Modules/Site/Repositories/Contracts/SiteContractorDrawingRepository.php`
- Modify: `apps/api/app/Modules/Site/Repositories/Eloquent/EloquentSiteContractorDrawingRepository.php`
- Modify: `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`
- Modify: `contracts/openapi/phases/site.yaml`
- Modify: `contracts/scripts/validate-site.test.mjs`

**Interfaces:**
- Consumes: current Contractor company/contract/handover and `site.drawing.submit` grant; immutable negative Site drawing reviews.
- Produces: `resubmissionOptions`, containing only an exact parent review ref and the safe label/reason fields needed to select a same-discipline revision.

- [x] **Step 1: Write failing API and contract tests** for an awarded Contractor's rejected/revise options and denied/suppressed foreign, approved, or unauthorised records.
- [x] **Step 2: Run the focused API/contract checks** and confirm the field is absent.
- [x] **Step 3: Implement the smallest explicit repository query and options projection, filtering each row through the existing submit scope.**
- [x] **Step 4: Re-run the focused API/contract checks** and confirm the current options read returns only safe exact parent refs.

### Task 2: Pin the BFF and typed command contract

**Files:**
- Modify: `apps/web/src/server/auth/dashboard-data.mjs`
- Modify: `apps/web/src/server/auth/dashboard-data.d.mts`
- Modify: `apps/web/src/server/auth/bff.ts`
- Modify: `apps/web/src/app/api/contracts/[contractId]/site-contractor-drawings/submit/route.ts`
- Modify: `apps/web/src/app/api/contracts/[contractId]/site-contractor-drawings/[drawingId]/approve/route.ts`
- Test: `apps/web/scripts/site-contractor-drawing.test.mjs`

**Interfaces:**
- Consumes: documented Site `decision` enum and optional `parentReviewRef`.
- Produces: typed submit input with optional parent ref and typed review input with decision, forwarded only from BFF code.

- [x] **Step 1: Write focused failing tests** for all allowed decision payloads, optional exact parent serialization, malformed values, and source-free BFF bodies.
- [x] **Step 2: Run the focused Node test** and confirm it fails because the new decision/parent contract is absent.
- [x] **Step 3: Implement minimal typed validation and forwarding** in the dashboard adapter and BFF routes, preserving response-status mapping.
- [x] **Step 4: Re-run the focused Node test** and confirm it passes.

### Task 3: Add decision and revision controls to existing cards

**Files:**
- Modify: `apps/web/src/app/(main)/dashboard/site/site-contractor-drawing-review-queue.tsx`
- Modify: `apps/web/src/app/(main)/dashboard/site/site-contractor-drawing-form.tsx`
- Test: `apps/web/scripts/site-contractor-drawing.test.mjs`

**Interfaces:**
- Consumes: BFF request bodies from Task 1.
- Produces: one accessible selector for the Consultant decision and a scoped exact-parent selector for a Contractor revision.

- [x] **Step 1: Write focused failing tests** for visible three-outcome controls, selected scoped parent-ref payload copy, retained retry IDs, and denial/error state copy.
- [x] **Step 2: Run the focused Node test** and confirm it fails because the controls and states are absent.
- [x] **Step 3: Implement the smallest controls using existing `NativeSelect`, `Input`, `Textarea`, `Button`, and status patterns.** Preserve a per-drawing retry command only for the selected decision.
- [x] **Step 4: Re-run the focused Node test** and confirm it passes.

### Task 4: Verify and checkpoint

**Files:**
- Modify: `specs/092-site-drawing-review-dashboard/spec.md`

- [x] **Step 1: Run focused web behavior tests, Biome lint, typecheck, production build, and `git diff --check`.** Use Node 22 where available; name unavailable or version-blocked checks.
- [x] **Step 2: Record exact commands/results and the lack of a browser end-to-end run in the task brief.**
- [x] **Step 3: Obtain fresh independent verification before any commit, push, merge, or deploy.** Read-only recheck confirmed the exact-parent, non-approval mapping, and label fixes; focused web tests, Node 22 typecheck/build, and `git diff --check` passed. No browser was used.

## Self-review

- The three implementation tasks cover every spec acceptance point; Task 1 owns source scoping, Task 2 owns trust-boundary validation, and Task 3 owns user-visible behavior.
- Later names match the defined `parentReviewRef` and `decision` fields.
- Tests cover source scoping, malformed values, retry identity, authorization/staleness feedback, and no sensitive browser fields.
- Scope remains confined to Site and web presentation/BFF layers; existing permission vocabulary is reused unchanged.
