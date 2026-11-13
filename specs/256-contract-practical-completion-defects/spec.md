# BA-F16 Contracts API: practical completion and defects

## Follow-up brief — completion draft reversion (2026-11-13)

- **Task ID:** M-05/W-05 completion form draft reversion.
- **Owned files:** `apps/web/src/app/(main)/dashboard/projects/[projectId]/contracts/[contractId]/completion/completion-actions.tsx`, `apps/web/scripts/contract-completion-navigation.test.mjs`, this spec, and the full-completion plan.
- **Contract boundary:** only synchronize the shared unsaved-navigation marker with whether each form differs from its rendered defaults. Preserve API payloads, capability checks, idempotency, exact-version history, and all activation/signature/payment gates.
- **Deferred checks:** no tests, lint, typecheck, build, browser, MySQL, or contract validation during this coding batch.
- **Base:** `0aa727c` on `dev`; pre-existing untracked `tmp/` is preserved.
- **Next dependency:** include the regression source in the coordinated Web/Contracts bulk verification and independent review; M-05/W-05 remain open.

## Brief

- Task: BA-F16 — Certify practical completion and track defects.
- Owned scope: Contracts API and its migrations, Contracts API feature regression
  source, Contracts phase OpenAPI/route inventory, this focused spec, and the
  bilingual Contract completion dashboard page with its same-origin BFF read route.
- Repository: `feature/blueprint-completion`; the checkout already contains
  unrelated and in-scope dirty work. Preserve it. Web presentation may only
  display API-backed completion data and current-actor capabilities.
- Required checks: none in this task. The owner explicitly deferred all checks
  to the final bulk pass; do not run tests, migrations, validators, static
  analysis, or other checks.

## API route inventory

All routes are under `/api/v1` and require current authenticated, scoped
authorization. The read route is the API upstream for the owner's same-origin
BFF path `GET /api/contracts/{contractId}/completion`, used by the dashboard
card at `/dashboard/projects/{projectId}/contracts/{contractId}/completion`.
The read envelope includes exact `scope` and version fields, server time as
`meta.data_as_of`, and explicit current-actor `capabilities`.

The same-origin BFF also accepts capability-gated command POSTs at
`/api/contracts/{contractId}/completion`. It validates the action-specific
body, trusted origin, CSRF token, and UUID command ID, then forwards the current
session and `Idempotency-Key` to the matching API route. The English and Arabic
page exposes configuration, issue, exact-version countersign, report, correction,
and closure forms only when the current API capability allows them.

| Method and route | Request shape | Purpose |
| --- | --- | --- |
| `GET /contracts/{contractId}/completion-workspace` | none | Read configuration, certificate versions, DLP state, scoped defects, and current-actor capabilities. |
| `PUT /contracts/{contractId}/completion` | `expected_configuration_record_version`, `defects_liability_duration_days`, `defect_closure_authority_role_id` (nullable) | Configure or explicitly clear the Contract-specific duration and closure authority using optimistic concurrency (`0` when no configuration exists). |
| `POST /contracts/{contractId}/completion-certificates` | `expected_contract_record_version`, `effective_date`, `outstanding_items[]`, `evidence_file_version_ids[]` | RE issues the next immutable certificate version. |
| `POST /contracts/{contractId}/completion-certificates/{certificateId}/commands:countersign` | `certificate_version` | Owner CEO records an internal approval against the exact issued version. |
| `POST /contracts/{contractId}/defects` | `certificate_id`, `certificate_version`, `description`, `responsible_party_reference` (UUID company ID), `evidence_file_version_ids[]` | Record a DLP defect linked to its Contract and effective certificate. |
| `POST /contracts/{contractId}/defects/{defectId}/commands:record-correction` | `correction`, `evidence_file_version_ids[]` | Append the responsible party's correction and evidence. |
| `POST /contracts/{contractId}/defects/{defectId}/commands:decide-closure` | `decision` (`accept` or `reject`), `reason` | Record a closure-authority decision; acceptance closes the defect. |

Identifiers in paths are UUIDs. Mutation bodies are strict (unknown keys are
rejected). Authenticated actor, role, company, event, and timestamps are
server-derived and cannot be supplied by a caller. Mutations use idempotency
keys and expected versions where applicable.

## Acceptance contract

1. An authorized execution Resident Engineer (RE) issues an immutable,
   monotonically versioned certificate containing the Contract, version,
   effective date, outstanding items, evidence references, issuer account and
   issue time.
2. The Owner CEO records an internal authenticated approval for the same
   certificate identifier and version. A certificate without that approval is
   pending and does not make the Contract effective for this workflow. An
   approval for a stale or different version is rejected. These records are
   not cryptographic or legal signatures.
3. Contract completion configuration stores a nullable positive
   `defects_liability_duration_days` and nullable
   `defect_closure_authority_role_id`. No duration or authority is assumed.
   Missing configuration fails closed: no effective DLP end date is returned,
   defects cannot be reported into the DLP workflow, and closure decisions are
   unavailable until their required setting exists. Configuration writes are
   bound to `expected_configuration_record_version` (`0` before the first
   write); stale writes conflict without changing the current values.
4. For a countersigned certificate with configured duration, the DLP end date
   is `effective_date + defects_liability_duration_days` calendar days. Date
   arithmetic is date-only and deterministic.
5. A defect report is accepted only against the same Contract's currently
   effective certificate and within its DLP dates. It retains the responsible
   party reference, evidence FileVersion IDs, reporter account, Contract ID,
   and certificate ID/version. Evidence references must resolve to available
   FileVersions scoped to that Contract.
6. Corrections append correction text, evidence, actor, and timestamp without
   erasing the report. Closure requires the configured role held by the
   current actor in current Contract scope; it stores the decision, reason,
   actor, role, and time. A rejected closure leaves the defect open; an
   accepted closure records it closed.
   The workspace also returns `can_record_correction` on each defect, derived
   server-side from the current actor's company, the exact responsible company,
   open status, the latest effective certificate ID/version, and current
   correction authority. It reveals no additional company data. The Web BFF
   requires this boolean and the correction selector contains only true rows;
   when role-level authority exists but no defect is eligible, EN/AR copy
   explains that no current open defect is assigned to the actor's company.
   The correction command re-evaluates that same predicate in its transaction
   after locking the defect; stale or ineligible source certificate/version,
   closed status, responsible-company mismatch, missing effective-certificate
   approval/configuration, or missing current correction authority is denied
   before correction, receipt, audit, or outbox writes.
7. Writes, command receipts, scoped audit facts, and outbox events commit in one
   transaction. Certificate versions, approvals, corrections, closure
   decisions, command receipts, and audit rows have database-level UPDATE and
   DELETE guards. Audit facts retain the current scoped actor, role, source
   references, and event linkage without storing free-text descriptions or
   closure reasons. Replays are idempotent; conflicting reuse, stale versions,
   wrong Contract/certificate, missing authority/configuration, and
   unauthorized actors fail closed.

## Non-goals and limits

No email, external signature provider, financial or retention effect, final
release, or production behavior. No default duration or closure authority is
introduced. No shared plan is owned here. No test or check command is permitted
in this task. The regression source is added but remains unrun.

## Payload examples

Workspace read response uses the common `{data, meta}` envelope:

```json
{
  "data": {
    "project_id": "<uuid>",
    "contract_id": "<uuid>",
    "versions": {
      "contract_business_version": 2,
      "contract_record_version": 4,
      "certificate_version": 1
    },
    "configuration": {
      "defects_liability_duration_days": 365,
      "defect_closure_authority_role_id": "owner-ceo",
      "record_version": 1
    },
    "certificate": {
      "certificate_id": "<uuid>",
      "certificate_version": 1,
      "effective_date": "2026-11-11",
      "outstanding_items": ["Complete the lobby paint touch-up"],
      "evidence_file_version_ids": ["<uuid>"],
      "issued_by_customer_account_id": "<uuid>",
      "issued_at": "2026-11-11T10:00:00Z",
      "owner_ceo_approval": {
        "approved_by_customer_account_id": "<uuid>",
        "approved_at": "2026-11-11T10:05:00Z"
      },
      "effective": true,
      "defects_liability_end_date": "2027-11-11"
    },
    "defects": [{
      "defect_id": "<uuid>",
      "certificate_id": "<uuid>",
      "certificate_version": 1,
      "description": "Hairline crack at lobby wall",
      "responsible_party_reference": "<company uuid>",
      "evidence_file_version_ids": ["<uuid>"],
      "reported_by_customer_account_id": "<uuid>",
      "reported_at": "2026-11-12T09:00:00Z",
      "status": "open",
      "can_record_correction": false,
      "corrections": [{
        "correction_id": "<uuid>",
        "correction": "Filled and repainted",
        "evidence_file_version_ids": ["<uuid>"],
        "actor_customer_account_id": "<uuid>",
        "recorded_at": "2026-11-13T09:00:00Z"
      }],
      "closure_decisions": [{
        "decision_id": "<uuid>",
        "decision": "accept",
        "reason": "Correction reviewed",
        "actor_customer_account_id": "<uuid>",
        "role_reference": "owner-ceo",
        "decided_at": "2026-11-14T09:00:00Z"
      }]
    }],
    "capabilities": {
      "can_configure": true,
      "can_issue_certificate": false,
      "can_countersign": true,
      "can_report_defect": true,
      "can_record_correction": false,
      "can_decide_closure": true
    }
  },
  "meta": { "data_as_of": "2026-11-14T09:00:00Z" }
}
```

`project_id` and `contract_id` are top-level response fields alongside
`versions`, `capabilities`, nullable `configuration`, nullable `certificate`,
and `defects`. Configuration and certificate are nullable when unset; the date and effective
flag remain null/false until both same-version Owner CEO approval and DLP
duration are present. `certificate_version` in `data.versions` is nullable
until issuance. Each defect has exactly the keys shown, with ordered append-only
`can_record_correction`, ordered append-only `corrections`, and
`closure_decisions` arrays.

## M-05/W-04 correction capability follow-up — 2026-11-13

The per-defect correction capability is current-actor scoped and the UI filters
its selector from that API boolean. API source coverage includes a responsible
company match, another company, a closed defect, and a stale certificate
version. The write path uses the same predicate after locking and re-reading
the latest effective certificate; API source coverage also proves stale and
unapproved certificate sources cannot create a correction, command receipt,
audit, or outbox event. Owner and Contractor company-responsibility cases are
mapped in [the task checklist](tasks.md). Web source coverage asserts filtered
options and the bilingual empty state. Source checks remain deferred;
M-05/W-04 remain open.

Configure (or clear) values:

```json
{
  "expected_configuration_record_version": 0,
  "defects_liability_duration_days": 365,
  "defect_closure_authority_role_id": "owner-ceo"
}
```

Issue a certificate:

```json
{
  "expected_contract_record_version": 4,
  "effective_date": "2026-11-11",
  "outstanding_items": ["Complete the lobby paint touch-up"],
  "evidence_file_version_ids": ["c8cb51b2-114e-4e92-8946-57a7e31c21db"]
}
```

These are shape examples only; the configured duration and closure role are
not endorsed business defaults.
