# Feature Specification: Site Contractor Drawing Dashboard

**Feature Branch**: `feature/dashboard-login-action-gates` (existing local worktree)
**Created**: 2026-10-27
**Status**: Draft — local implementation in progress; owner review at end
**Input**: Complete the approved Contractor drawing submission and Consultant approval flow in the Site dashboard.

## User journey

### User Story 1 — Submit and review a Contractor drawing (Priority: P1)

A Contractor Site Engineer working under an active Site-enabled Contract uploads a proposed shop drawing against the current Consultant-approved Design revision and submits it. A currently appointed Consultant Site Engineer with the matching scoped grant can find and approve it for field use. Once approved, it is selectable by the existing inspection and RFI source pickers.

**Independent Test**: With synthetic Contract, handover, Design revision, file and scoped grants, exercise upload → submission → Consultant queue → approval → selection by an inspection/RFI options read.

**Acceptance Scenarios**:

1. Given a current eligible Contract and drawing source, when the Contractor uploads and submits, then the API stores a private exact FileVersion pin and returns only the opaque record/version refs needed by the UI.
2. Given a submitted drawing, when an appointed, correctly scoped Consultant reviews it, then approval is recorded atomically with its audit and outbox event.
3. Given a stale Design revision, wrong Contract/company/discipline, unavailable Contract/handover, or revoked grant, when a user attempts upload, submit, list or approval, then the operation is denied or concealed and does not change Site state.
4. Given an approved drawing, when existing Site inspection and RFI option reads run, then only the exact currently eligible approved drawing is selectable.

## Functional requirements

- **FR-001**: The Site module MUST expose only Design revisions currently approved for field under the exact Contract's project and matching discipline.
- **FR-002**: Contractor upload MUST bind actor, company, project, Contract, proposed drawing and immutable FileVersion ownership server-side; browser input MUST NOT select authority, storage locator, owner, or business version.
- **FR-003**: Submission MUST reuse the current active Contract, completed three-party handover, matching current grant and existing idempotent command rules.
- **FR-004**: The Consultant review queue MUST include only submissions in the reviewer’s current appointed company, Contract, discipline and authorization scope.
- **FR-005**: Approval MUST recheck current authority and exact source/version, preserve the immutable original FileVersion pin, and commit business change, receipt, audit and outbox atomically.
- **FR-006**: The authenticated Next.js BFF MUST expose safe allowlisted data and same-origin/CSRF-protected commands; the dashboard MUST provide upload/submit and review/approval states without duplicating shared UI primitives.
- **FR-007**: Rejection/resubmission behavior and SLA/deadline policy MUST remain out of scope until separately specified.

## Scope boundaries and dependencies

- Requires an already Active/Available signed Contract, completed current three-party handover, and current approved Design revision. Contract lifecycle signing and work-item creation are separate work.
- Uses the existing Site command and Controlled Evidence interfaces; Site may not write another module’s tables.
- No new authority or data may be inferred from UI visibility.
- No notification delivery, Autodesk activation, provider setup, or external file service is included.

## Success criteria

- Allowed current Contractor and Consultant users can complete the approved submit-to-approve path through the dashboard against MySQL-backed APIs.
- Wrong-scope, stale-source and revoked-authority cases fail closed with no record, receipt, audit or outbox partial write.
- The approved exact drawing becomes available to existing Site inspection and RFI source readers.
- Focused MySQL, dashboard, contract, static and formatting checks pass; no Site story is marked done before owner review.

## Open decisions

None blocks this bounded approved-drawing workflow. Rejection/resubmission and SLA policy remain explicitly unresolved and excluded.
