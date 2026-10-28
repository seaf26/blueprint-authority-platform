# Design Transmittal Issue Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let an authorized Design Document Controller prepare a draft, upload a transmittal-owned private cover letter, and issue a nonempty transmittal that pins exact drawing revisions.

**Architecture:** Add Design-owned draft and issue records with repository-backed transactions. Recheck the current scoped grant and appointment on issue, lock the draft and included revisions, allocate the confirmed `BA-TR` sequence, then atomically persist status, audit, command receipt, and outbox event. Extend Controlled Evidence through an explicit transmittal-draft owner binding; never reuse a drawing-revision-owned version as a cover letter. The Owner company comes from the authoritative project record.

**Tech Stack:** Laravel, Eloquent/query-builder repositories, MySQL-authoritative schema, Passport, PHPUnit, OpenAPI YAML and JSON Schema.

**Spec:** Approved Design module review; Phase 1 tasks D-02/D-03; BA-D04 acceptance criteria; `contracts/openapi/phases/design.yaml` and `contracts/fixtures/design.fixture.json`.

## Global Constraints

- Keep file bytes and private locators in Controlled Evidence; Design stores exact FileVersion references only.
- Require current project-scoped `design.transmittal.issue` authority and an effective Design appointment.
- Reject empty packages, mismatched evidence or unauthorized senders without allocating a number or writing an event.
- A sent package is immutable and retains the exact included revision IDs and versions.
- Do not start receipt-based SLA timing here; review duration/calendar remain unresolved.
- Do not claim notification delivery; commit a notification-ready domain event to the outbox.
- No deployment, merge, push, or real provider activity.

## Review Focus

- Concurrent issue attempts must allocate one unique number and one sent transition.
- Retried command IDs must replay the same result only for identical input.
- A changed revision/file version after draft creation must be rejected or remain pinned to the draft snapshot, never silently substituted.
- Missing, cross-project, wrong-owner, or unavailable evidence must fail closed.
- A grant revoked between precheck and transaction must not issue the package.

---

### Task 1: Add the failing Design transmittal integration tests

**Files:**
- Create: `apps/api/tests/Feature/Design/DesignTransmittalTest.php`

**Interfaces:** Use the existing Passport auth, current-action execution guard, Design appointment and grant fixtures, exact FileVersion source, audit, and `outbox_messages` conventions.

- [x] Test draft creation, transmittal-owned cover-letter upload, then issue; assert server-derived Owner recipient, exact revision/file-version snapshot, `BA-TR-0001`, sent state, audit and outbox.
- [x] Test empty package, unauthorized role, wrong-scope evidence and stale expected version leave no issue number, mutation or outbox event.
- [x] Test identical retry returns the same issue and changed command reuse conflicts. Draft-command retry remains the original result even after issue.
- [x] Run the focused PHPUnit file and confirm failure because transmittal routes/tables do not exist; later retry regression was also observed failing before its fix.

### Task 2: Implement migration, model and repositories

**Files:**
- Create: `apps/api/database/migrations/<timestamp>_create_design_transmittal_tables.php`
- Create: `apps/api/app/Modules/Design/Models/DesignTransmittal.php`
- Create: `apps/api/app/Modules/Design/Repositories/Contracts/DesignTransmittalRepository.php`
- Create: `apps/api/app/Modules/Design/Repositories/Eloquent/EloquentDesignTransmittalRepository.php`
- Modify: `apps/api/app/Modules/Design/Providers/DesignServiceProvider.php`
- Modify/add: `apps/api/app/Modules/ControlledEvidence/DTOs/` and `Services/` for a scoped transmittal-draft upload without weakening revision ownership checks.

**Interfaces:** Repository methods create/find draft, lock issue inputs, persist command receipt, allocate project-scoped sequence, append audit and transactional outbox event.

- [x] Store draft fields, pinned included revisions, issue metadata, sequence state and command idempotency with unique constraints.
- [x] Keep transaction ownership in the service; repository methods must not open nested independent transactions.
- [x] Run the focused migrations and migration rollback/reapply smoke check in a disposable SQLite database.

### Task 3: Implement the create and issue service/controller/routes

**Files:**
- Create: `apps/api/app/Modules/Design/Services/DesignTransmittalService.php`
- Create: `apps/api/app/Modules/Design/Http/Controllers/CreateDesignTransmittalController.php`
- Create: `apps/api/app/Modules/Design/Http/Controllers/IssueDesignTransmittalController.php`
- Modify: `apps/api/routes/api.php`

- [x] Validate only documented inputs; derive recipient Owner company, actor/company, timestamps and issue number server-side.
- [x] Require a transmittal-owned exact Controlled Evidence FileVersion for the cover letter and exact revision-owned versions for all included revisions.
- [x] Apply current grant, appointment, role, project and concurrency checks at issue time.
- [x] Atomically commit the sent snapshot, audit, idempotency receipt and notification-ready outbox events.
- [x] Return the same safe result on identical retry; reject command reuse with changed payload.
- [x] Re-run the focused tests and confirm they pass.

### Task 4: Align contracts and record evidence

**Files:**
- Modify: `contracts/openapi/phases/design.yaml`
- Modify: `contracts/schemas/design-contracts.schema.json`
- Modify: `contracts/fixtures/design.fixture.json` and its validator as required.
- Create: `specs/044-design-transmittal-issue/brief.md`
- Create: `specs/044-design-transmittal-issue/verification.md`

- [x] Specify the draft-creation and cover-letter upload requests needed by the existing issue command and their failure behavior.
- [x] Verify the existing fixture exercises exact version pinning, number allocation, retry and notification-ready outbox evidence.
- [x] Run Design feature tests, the full API test suite, formatting/static analysis, OpenAPI lint, all contract validation, migration smoke, and `git diff --check`.
- [x] Record the exact results and limits; leave owner review pending.
