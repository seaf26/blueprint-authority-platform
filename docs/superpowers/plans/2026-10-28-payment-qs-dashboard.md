# QS Certification Queue and Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an authorized Consultant Quantity Surveyor review a pending Contract claim and certify its submitted quantity through the already verified command.

**Architecture:** Add a read-only Payments API queue scoped to one Contract and filtered through current authorization, Consultant appointment, active Contract, and completed handover. Connect it to the existing Next.js dashboard through the server-side BFF; keep the existing QS command authoritative.

**Tech Stack:** Laravel modular monolith, MySQL, Next.js dashboard, existing BFF/session/CSRF utilities, OpenAPI 3.1.

**Spec:** `specs/088-payment-qs-certification-dashboard/spec.md`

## Global Constraints

- MySQL is authoritative; never use SQLite.
- Current Contract grant, effective Consultant Execution appointment, and completed three-party handover are required for every queue read and mutation.
- Queue only submitted claims without an existing QS decision; reveal no storage locator or unnecessary Contractor identity.
- Use exact canonical decimal strings and forward business/concurrency versions to the existing QS command.
- No money, payment scheduling, Owner approval, bank evidence, paid state, deployment or external-provider behavior.
- Use the existing dashboard shell, shared components, semantic theme tokens, and accessible states. Do not add a new theme or UI primitive.

## Review Focus

- A claim submitted before a user's grant is revoked: the queue must stop returning it immediately.
- A Contract whose handover is missing: deny queue access even if its availability flag is set.
- A QS-certified claim: remove it from the pending queue; exact idempotent retry returns the original decision.
- Over-precision/exponent/negative quantity: reject without rounding or coercion.
- Cross-contract or stale record versions: deny and preserve the claim.

---

### Task 1: Contract-scoped QS queue API

**Files:** Payments queue repository/service/controller/provider/routes; Payments feature tests; Payments OpenAPI and focused contract test; `specs/088...` evidence.

- [ ] Add failing isolated-MySQL tests for authorized pending-claim list, wrong grant/appointment/handover denial, cross-contract denial, and exclusion after QS decision.
- [ ] Implement a bounded read model that loads exact submitted claim/line versions and excludes claims with a current QS decision; preserve current authority checks.
- [ ] Publish response with exact ids/versions and canonical quantity strings; omit object-storage internals and unnecessary Contractor identity.
- [ ] Run the focused MySQL and OpenAPI tests.

### Task 2: Dashboard BFF and form

**Files:** Next.js server data/BFF route, authenticated Contract/Payments dashboard page and tests; reuse existing components only.

- [ ] Add failing web tests for session-protected queue read, strict same-origin/CSRF command, exact version forwarding, and persistent idempotency key on ambiguous retry.
- [ ] Add clear loading, empty, error and denied states; show claim line/quantity/unit and a simple decimal/reason form.
- [ ] Submit only to the existing QS command. Show success and refresh/remove the claim after the API confirms.
- [ ] Run focused web data/BFF tests, Biome/lint, TypeScript check and production build.

### Task 3: Integrated verification

- [ ] Rerun isolated-MySQL queue and existing Claim/QS command regression tests.
- [ ] Run Payments contract tests, Redocly, Pint, targeted PHPStan, web type/lint/build, and `git diff --check`.
- [ ] Record actual results and leave owner/story/gate acceptance open.
