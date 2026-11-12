# D-02 — Current authorization at Design drawing/revision write boundaries

## Checkpoint

- **Task:** D-02 — Design drawing register and exact immutable revision/evidence lifecycle; implementation checkpoint, not task acceptance.
- **Baseline:** `5470a1d` on `feature/blueprint-completion`, with the current implementation batch intentionally uncommitted.
- **Owner scope:** retain the approved drawing registration, revision reservation, private upload, and exact evidence-attachment contract while rechecking current authority inside each transactional write boundary.
- **Owned files:**
  - `apps/api/app/Modules/Design/Services/DesignDrawingRegistrationService.php`
  - `apps/api/app/Modules/Design/Services/DesignDrawingRevisionService.php`
  - `apps/api/tests/Feature/Design/DesignDrawingRegistrationTest.php`
  - `specs/166-d02-current-design-write-authorization/spec.md`
- **Required contracts:** `specs/025-design-drawing-register-runtime/brief.md`, `specs/036-design-revision-evidence-binding/brief.md`, `specs/039-design-revision-provenance/brief.md`, `specs/042-design-private-version-upload/brief.md`, Design OpenAPI drawing/revision operations, and current scoped-grant/Design appointment/discipline-assignment policies.

## Exact acceptance for this checkpoint

1. An authorized Design Engineer can register a draft drawing only for an approved discipline with the current `design.drawing.register` authority, active Design appointment, and active assignment for that project/discipline. Project drawing-number uniqueness, immutable audit/outbox behavior, idempotent receipt semantics, and frozen-discipline denial remain unchanged.
2. The same current actor/policy/assignment requirements apply when reserving a revision or binding an exact private original FileVersion. Revision-code uniqueness, reservation state, FileVersion provenance, scoped metadata lookup, private-byte behavior, and existing upload callback recheck remain unchanged.
3. Immediately before each registration/reservation/attachment transaction reads a command receipt or writes a domain record, it re-resolves the authenticated user's customer account and validates the exact current permission, appointment, project, Design discipline, and assignment. A changed account mapping, revoked/narrowed grant, ended appointment, or removed assignment produces no receipt, record, audit, or outbox write.
4. A currently authorized identical retry still follows the existing replay path. This change does not invent a history/export endpoint, new approval authority, prefix policy, upload provider, or file access mechanism.

## Current behavior and proven gap

The current D-02 runtime already has the approved register/reserve/upload/attach commands, case-insensitive drawing/revision uniqueness, scoped exact FileVersion provenance, row-locked freeze/reservation transitions, audit/outbox writes, and local preview action grant plus Structural assignment. `uploadEvidenceFile` already receives a current-authorization callback from Controlled Evidence before it accepts/replays bytes.

`DesignDrawingRegistrationService::register`, `DesignDrawingRevisionService::reserve`, and `DesignDrawingRevisionService::attachEvidence` perform their authority/assignment checks before opening their database transactions. They then read idempotency state and can write based on a prechecked actor. A grant/appointment/assignment can change between that first check and the write transaction. This is inconsistent with the accepted current-policy requirement and with the upload path's callback recheck.

The narrow fix repeats the existing policy at the start of each write transaction, before receipt lookup or persistence, and confirms the current account is still the initially authenticated account. The first source pass missed the `QueryException` recovery branches: after a failed transaction they also read command receipts and duplicate records without current authorization. Those recovery branches now recheck the same current account, grant/appointment policy and active discipline assignment before any receipt or duplicate read. The fix reuses existing policy methods and does not add an authorization model.

## Dependencies and synthetic preview data

- **Runtime dependencies:** `CurrentCustomerAuthority`, active Design appointment, `design_discipline_assignments`, `DesignDisciplineFreezeRepository`, scoped drawing/revision repositories, controlled-evidence exact version reader/upload service, registration audit, and transactional outbox.
- **Synthetic source regression:** `DesignDrawingRegistrationTest` creates a synthetic Consultant Design Engineer, project, current scoped grant, appointment, active Architectural assignment, drawing/reservation, and exact original FileVersion. It revokes the current grant after the initial policy hydration and before the transaction's recheck, asserting no new write.
- **Local preview:** `LocalDesignRevisionPreviewSeeder` already supplies `preview.design-consultant@example.test`, a private environment-held password, action grant `...0011` (`design.drawing.register`, `design.revision.upload`) and active Structural assignment `...0012`. Credentials are never included here. The existing local-only guard, read grant, appointment, draft revision, and synthetic PDF remain unchanged.
- **Recovery-path regression source:** a synthetic repository `QueryException` is induced after the write-time policy check; the mocked current assignment becomes inactive, and the request must return the assignment denial without a second command-receipt or duplicate-record read and without drawing/audit/outbox writes.

## Deferred bulk verification

Per the owner's current batch instruction, no tests, seed command, lint, static analysis, typecheck, build, browser walkthrough, migration, contract validation, or commit is executed now. The later bulk pass must run:

1. The focused D-02 MySQL API lifecycle tests, including new revocation-between-precheck-and-write cases for register, reserve, and attach, and assertions for zero record/audit/outbox effects.
2. The registration `QueryException` recovery regression, confirming policy is rechecked before receipt/duplicate reads.
3. Existing allowed/denied grants, expired/revoked appointment, missing assignment, wrong discipline, frozen discipline, duplicate number/code, command replay/conflict, exact evidence provenance, private storage, and tenant/guessed-ID checks.
4. Contract/OpenAPI validation and full PHP static/API suites; a MySQL concurrency check for unique number/code and receipt behavior.
5. Authenticated English/Arabic local preview walkthroughs for register, reservation, upload/attach, denied/missing assignment, stale/duplicate/frozen, and unavailable states. Never record credentials in evidence.

## Unresolved decisions and boundaries

- BA-D02's project drawing-number prefix warning is now implemented as an optional, Design-owned project setting in `specs/025-design-drawing-register-runtime/brief.md`. The setting defaults to unset, is versioned and auditable, and only drives an English/Arabic advisory in the drawing-registration form; it never blocks or rewrites registration. Its API, persistence, BFF, and regression sources are present but remain unverified in the coordinated bulk pass.
- A new Design revision-history/export contract, decision history, approval authority, provider configuration, retention/deletion policy, CAD/Autodesk behavior, public/signed URLs, signatures, and deployment are out of scope.
- D-02 remains open pending the deferred MySQL/bilingual verification, broader Design acceptance, and Owner review.

## 2026-11-09 recovery-path correction

- Rechecked current actor, company, permission, appointment, discipline, and assignment before `QueryException` recovery reads in drawing registration, revision reservation, and evidence attachment.
- Added a synthetic registration conflict regression source for an assignment removed after the transactional authorization check. It asserts the denial and no drawing, audit, or outbox writes.
- No tests, lint, static analysis, or browser commands were run; D-02 remains open for the bulk verification phase.
