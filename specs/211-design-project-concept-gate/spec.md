# D-01 Project-specific optional Architectural concept gate

> **Superseded for runtime behavior:** the original setting-only scope below describes the first implementation slice. Specification [226](../226-design-concept-approval-runtime/spec.md) now defines the approved concept submission/decision lifecycle and exact-version transmittal linkage. Keep the original constraints on unset/disabled gates, project ownership, and no inferred approval.

## Purpose and scope

Add a nullable project-level Design setting that governs whether formal Architectural transmittal issue is available. This is a Design-owned setting and command; the Projects module remains the owner of project identity and core project settings. The setting supports three states:

| Stored value | API state | Formal Architectural transmittal issue |
| --- | --- | --- |
| No setting row, or stored `enabled = null` | `unset` | Unavailable; return a stable fail-closed gate error before allocating an issue number or writing an issue, audit, or outbox record. |
| `enabled = false` | `disabled` | The concept prerequisite is explicitly waived for this project; current formal Architectural issue checks continue. |
| `enabled = true` | `enabled` | A concept approval is required. Under superseding spec 226, issue is allowed only when the latest submitted concept has an exact approved decision for the same FileVersion and business version. Never infer approval from a revision, sign-off, or freeze. |

Non-Architectural transmittals are unaffected by this setting. Creating or editing a draft remains possible; the gate is enforced at the formal issue transition. This slice does not create concept files, concept approval records, approval linkage, or new approval authority. No financial, legal-signature, or external-provider effect is introduced.

## Exact current sources examined

- D-01 project register and current authority: `specs/027-design-discipline-leads/brief.md`, `specs/027-design-discipline-leads/verification.md`.
- Design model and concept rule: `specs/005-design-contracts/spec.md`, `specs/005-design-contracts/verification.md`, `contracts/fixtures/design.fixture.json` (`conceptGateEnabled`, nullable `conceptApproval`), `contracts/schemas/design-fixture.schema.json`, and the evaluator in `contracts/scripts/validate-design.mjs`.
- Current register/read policy: `apps/api/app/Modules/Design/Http/Controllers/DesignProjectDisciplineRegisterController.php`, `apps/api/app/Modules/Design/Services/DesignWorkspaceAccess.php`.
- Current configuration write policy and transaction pattern: `apps/api/app/Modules/Design/Http/Controllers/AssignDesignDisciplineLeadController.php`, `apps/api/app/Modules/Design/Services/DesignDisciplineLeadAssignmentService.php`, `apps/api/app/Modules/Design/Repositories/Contracts/DesignProjectDisciplineRepository.php`, and `apps/api/app/Modules/Design/Repositories/Eloquent/EloquentDesignProjectDisciplineRepository.php`.
- Current formal issue transition and issue-number allocation order: `apps/api/app/Modules/Design/Http/Controllers/IssueDesignTransmittalController.php`, `apps/api/app/Modules/Design/Services/DesignTransmittalService.php`, and `apps/api/app/Modules/Design/Repositories/Eloquent/EloquentDesignTransmittalRepository.php`.
- `contracts/openapi/phases/design.yaml` also contains a proposed `design.drawing.submit` operation, but `apps/api/routes/api.php` has no matching runtime route/controller. This slice applies the gate at the existing runtime formalization boundary: issuing a transmittal with an exact locked Architectural revision snapshot.
- HTTP route registration: `apps/api/routes/api.php`.
- Shared Design wire contract: `contracts/openapi/phases/design.yaml`, `contracts/schemas/design-contracts.schema.json`.
- Route evidence: `contracts/fixtures/api-route-inventory.fixture.json`; source inventory generator/validator is `contracts/scripts/validate-api-route-openapi-coverage.mjs`.
- Existing Design synthetic identity and project fixture pattern: `apps/api/tests/Feature/Design/DesignDisciplineLeadAssignmentTest.php`; contract-level concept fixture identity/source is in `contracts/fixtures/design.fixture.json`.

## Ownership and data

- Persist the configuration, command receipts, and any gate audit/outbox facts only in new `design_project_concept_gates` and `design_project_concept_gate_commands` tables. Do not add columns to or write `projects` rows.
- Reference `projects.id` only as a scoped foreign key, following existing Design tables. The API obtains project existence and owner/company references through existing project readers/identity access services.
- Store a stable gate record ID, `project_id`, nullable `enabled`, monotonic `settings_version`, monotonic `business_revision`, last command ID/fingerprint, configuring actor/account and timestamps. Absence of a record is logically unset; writing `enabled: null` creates or versions an explicit unset record so clearing is auditable.
- The command receipt captures the command ID, fingerprint, project, input setting, expected and resulting versions, actor, and immutable response snapshot. A changed request reusing a command ID conflicts.
- A Design-owned per-project lock row serializes first-time configuration, later setting changes, and Architectural issue checks even when no gate setting row exists. Gate state, command receipt, Design audit, and typed outbox event commit in one MySQL transaction. Identical retries return the original receipt without another audit/outbox event. Recheck actor's current grant and appointment before replaying a receipt.
- This original setting-only slice did not add concept records. The separately scoped implementation in spec 226 owns the concept FileVersion, immutable decision, and exact-version issue link; until that workflow has a current approval, `enabled=true` fails closed with `CONCEPT_APPROVAL_REQUIRED`.

## Synthetic identities and fixtures

Use no live account, project, or evidence. API regression tests should follow the existing deterministic fixture in `DesignDisciplineLeadAssignmentTest.php`:

- Project: `72000000-0000-0000-0000-000000000001` (synthetic Design project).
- Owner company: `52000000-0000-0000-0000-000000000001`.
- Consultant company: `52000000-0000-0000-0000-000000000002`.
- Consultant Project Director account: `62000000-0000-0000-0000-000000000001`, role `consultant-project-director`, current project grant `design.discipline.configure`.
- Synthetic consultant discipline engineer: `62000000-0000-0000-0000-000000000002`, only used to prove a non-Director with the same permission is denied.
- Active Design appointment: project above, Consultant company above, `status=active`, current dates, authorized role list consistent with the test actor.
- Read tests use a project-scoped `design.workspace.read` grant and active Design appointment for consultant readers; owner-company read behavior follows `DesignWorkspaceAccess`.
- Contract fixture continues using its existing synthetic project and actor IDs. Add unset/enabled/disabled configuration cases and preserve `conceptApproval: null`; no production identity or real concept file is seeded.

## HTTP/API contract

Base prefix: `/api/v1`.

### Read

`GET /projects/{projectId}/design/concept-gate`

- Requires authenticated current `design.workspace.read` project scope and the same owner/active-Design-appointment handling as the Design project register.
- Success envelope:

```json
{
  "data": {
    "project_id": "<project UUID>",
    "enabled": null,
    "state": "unset",
    "settings_version": null,
    "business_revision": null
  },
  "meta": { "correlation_id": "<UUID>", "data_as_of": "<date-time>", "source_version": 1 }
}
```

- Missing configuration and explicit-null configuration both project as `unset`; a cleared row retains its actual versions.
- An inaccessible or unknown project is indistinguishable (`404 PROJECT_NOT_FOUND`).

### Configure or clear

`POST /projects/{projectId}/design/concept-gate`

- Requires a current project-scoped `design.discipline.configure` grant, active Design appointment, and the existing `consultant-project-director` role restriction used by discipline configuration. No new role, permission, or grant is created. Re-evaluate authorization inside the transaction and before retry receipt replay.
- Request fields (reject unknown fields):
  - `enabled`: required nullable boolean.
  - `expected_settings_version`: required nonnegative integer; use `0` when no gate row exists and otherwise the current version.
  - `command_id`: required UUID idempotency key.
- First setting returns `201`; update, clear, and identical replay return `200`.
- Success returns the same state fields plus `command_id` and `replayed`.
- Reject stale versions with `409 VERSION_CONFLICT`; changed command ID reuse with `409 COMMAND_ID_REUSED`; invalid shape/unknown fields with `422`; denied current authority with the existing indistinguishable project-scope denial policy.

## Formal submission integration

At `DesignTransmittalService::issue`, derive disciplines from the transmittal draft reloaded under lock and its immutable included-revision snapshot, then check the gate before allocating an issue number:

1. Determine whether the snapshot includes `architectural`.
2. If it does not, do not consult the gate.
3. If it does, read this Design-owned setting under the same project scope and transaction.
4. For unset, return `CONCEPT_GATE_UNCONFIGURED` (HTTP 409) without issue-number sequence mutation, issue status change, command receipt, audit, or outbox write.
5. For enabled, return `CONCEPT_APPROVAL_REQUIRED` (HTTP 409) without those effects. No approval is inferred or accepted in this slice.
6. For disabled, proceed through all existing exact-revision, file-version, appointment, grant, concurrency, command, audit, and outbox checks unchanged.

The API error is a nonretryable conflict requiring project configuration or the future concept workflow. Draft creation and non-Architectural issues remain unaffected.

## Acceptance criteria

1. A project with no row reads as unset; an explicit null clears the setting and remains versioned/audited.
2. An authorized Director can set enabled, disabled, or null; versions and business revisions advance monotonically with one audit/outbox per accepted command.
3. A stale expected version conflicts without mutation; identical retry replays the immutable result; changed reuse conflicts; concurrent writes serialize on the project setting row/unique project key.
4. Missing, revoked, expired, wrong-project, wrong-company, wrong-role, or appointment-less authority cannot configure or replay. A valid read grant cannot mutate.
5. Unknown request fields and non-boolean non-null values are rejected.
6. Unset and enabled settings prevent formal Architectural issue before sequence allocation and emit no issue side effects. Disabled permits the existing issue lifecycle. Non-Architectural issue behavior is unchanged in all three states.
7. Public route inventory, OpenAPI, contract schema/fixture, and runtime route agree. Design tables remain Design-owned; no Projects-owned write is introduced.
8. Add regression sources, but defer all execution to the owner's coordinated bulk run; do not run tests, lint, typecheck, build, validators, migrations, or browser checks in this task.

## Explicit assumptions and limits

- “Formal Architectural submission” means issuing a Design transmittal containing one or more Architectural revisions, not creating a draft.
- `design.discipline.configure` plus `consultant-project-director` and a current Design appointment is reused from the existing runtime configuration path. Seaf's standing 2026-11-10 authorization clears the permission-ID approval gate for this bounded flow; no grant is created or widened by this code. Lead Architect rights and dependency closure authority remain unresolved.
- The setting-only implementation correctly failed closed when enabled. Spec 226 extends it with upload, review/decision, and exact FileVersion linkage; an enabled gate remains blocked unless that complete workflow provides a current approval.
- Bulk execution and independent review are intentionally pending.
