# D-05 — Design decision history and local workflow preview

## Checkpoint

- **Task:** D-05 — exact Design technical sign-off, CEO decision, durable decision history, and Design freeze/readiness dependency; implementation checkpoint, not task acceptance.
- **Current revision:** `5470a1d` on `feature/blueprint-completion`; implementation changes remain uncommitted in the preserved worktree.
- **Owner scope:** make the existing local-only Design preview capable of exercising the already-authorized sign-off and CEO-decision sequence. Do not change Design command semantics, persistence history, public revision-read shape, or export behavior.
- **Owned files:**
  - `apps/api/database/seeders/LocalDesignRevisionPreviewSeeder.php`
  - `apps/web/src/server/auth/preview-login.mjs`
  - `apps/web/src/server/auth/preview-login.d.mts`
  - `apps/web/src/lib/auth/login-flow.mjs`
  - `apps/web/src/lib/i18n/dashboard-locale.ts`
  - `apps/web/scripts/preview-login.test.mjs`
  - `specs/165-d05-design-decision-history-checkpoint/spec.md`
- **Required contracts:** `specs/051-design-ceo-decisions/brief.md`, `specs/052-design-discipline-freeze-g1/brief.md`, `contracts/openapi/phases/design.yaml`, current Design decision services/repositories, existing local-preview guards, and `specs/121-design-revision-preview-seed/spec.md`.

## Accepted behavior for this checkpoint

1. The existing local-only Design preview seeder creates or verifies a deterministic Owner Technical Reviewer with `design.workspace.read` and `design.signoff.record`, plus a distinct deterministic Owner CEO with `design.workspace.read`, `design.ceo.approve`, and `design.ceo.reject`. Both are project-scoped to the existing synthetic Design preview project and remain subject to the existing development/local-host/local-API/password gates.
2. The matching login shortcuts are explicit role identifiers, have English and Arabic labels, and exchange configured private environment credentials only through the existing same-origin preview-login route. Password values are never written, shown, logged, or returned.
3. The seeded revision remains a synthetic Structural draft with its existing exact private evidence chain. The preview does not seed a technical sign-off, CEO decision, transmittal receipt, assignment, freeze, approval, or any production-like decision; users must use the existing guarded workflow in order.
4. Existing service behavior remains authoritative: decision writes recheck current scoped grant, exact revision versions, assignment, Major-comment state, and signer/CEO separation inside their transaction; sign-off and CEO records, audit, and outbox entries are durable existing records.

## Existing behavior and demonstrated gaps

`DesignDecisionService` and `EloquentDesignDecisionRepository` already persist one sign-off and one CEO decision per exact revision, preserve the sign-off during a rejection, advance the revision status/version through the current workflow, and write audit/outbox records. `EloquentApprovedDesignRevisionReader` rechecks the exact approved revision, CEO decision, and immutable evidence before a downstream consumer may use it. Before this checkpoint, the revision list exposed current status and versions but omitted the persisted decision history and rejection reason.

The revision response now defines a limited decision-history object alongside each exact revision. It is visible only through the existing project and Design-discipline scoped revision read, and includes immutable technical sign-off and CEO decision record IDs, actors, source/result versions, timestamps, decision, and the recorded rejection reason. Open reservations return null facts. The BFF validates and maps the closed shape; the existing revision page renders it in English and Arabic. No history export, extra endpoint, pagination, delivery, or queue is added. The endpoint's existing Design visibility check remains the audience boundary; command authority is unchanged and is rechecked for every write.

The Owner Reviewer and distinct Owner CEO accounts and grants are seeded. The remaining local-preview gap was that the CEO role existed in localized copy and the seeder but was missing from the server-side preview-login allowlist and shared TypeScript role union, so the browser could not submit that role. The code now includes it in both; the authenticated browser workflow remains part of bulk verification.

## Dependencies and synthetic source data

- **Existing local-only prerequisites:** the guarded MySQL loopback `blueprint_authority_platform_local` database, the preview project `fb2d6a10-59f9-4ed7-9e02-471d263e8877`, its Owner company/account prerequisite, the existing Structural drawing/revision/file-version/private-PDF chain, and `LocalDesignRevisionPreviewSeeder` fail-closed collision and local-environment checks.
- **Existing roles:** `design-consultant`, `design-document-controller`, `design-owner-document-controller`, and `design-owner-reviewer`. The reviewer is upgraded only by the supported sign-off permission.
- **Added synthetic local role:** `design-owner-ceo`, a distinct Owner account with only Design workspace read and CEO approve/reject permissions for the existing preview project. Its deterministic email and account/grant identifiers are source constants, but credentials remain only in the operator's private environment configuration.
- **Workflow order for later browser verification:** Consultant Document Controller issues a package; Owner Document Controller receives it and assigns the reviewer; Owner Reviewer records technical sign-off; distinct Owner CEO approves or rejects. The seeder does not bypass any prerequisite or manufacture historical decisions.

## Deferred bulk verification

Per the owner's current batch instruction, no seed command, test, lint, static analysis, typecheck, build, browser walkthrough, contract validation, migration, or commit is executed now. The later bulk pass must cover:

1. Source/API checks for the exact local-only environment/database/host/password gates, idempotent controlled preview account/grant updates, and refusal of conflicting identities.
2. The Design sign-off and CEO lifecycle with exact current version, current grants, active assignment, open-Major blocking, rejection reason, signer/CEO separation, idempotent retry, audit, and outbox checks against MySQL.
3. An authenticated English and Arabic walkthrough through each supported preview role, including denied/no-assignment, sign-off, approval, rejection, stale, and inaccessible states. No credentials are to be logged in verification evidence.
4. Current revision-list/OpenAPI closed-shape validation to ensure only the documented decision-history fields are exposed and no storage fields or bytes are introduced.
5. Freeze/readiness and downstream approved-revision handoff verification after the Design decision sequence is available.

## Unresolved decisions and boundaries

- Verify that the existing project and Design-discipline read scope is appropriate for viewing signer/decider identities and rejection reasons. No broader authorization or export permission is implied by this checkpoint.
- No decision-history PDF/export, legal signature, notification delivery, SLA/queue policy, transmittal assignment bypass, freeze/unfreeze rule, Tender publication behavior, or API business workflow is added here.
- D-05 remains open pending the deferred MySQL/bilingual verification, complete freeze/readiness evidence, and Owner review.

## 2026-11-12 scoped decision-history read checkpoint

- The existing revision-list API now joins immutable sign-off and CEO decision facts by project, drawing, and exact revision scope. The localized history row shows recorded actors, versions, timestamps, record identifiers, decision, and rejection reason; the BFF fails closed on malformed/inconsistent history, including gaps in sign-off business versions or consecutive record versions, history that does not end at the revision's current business/record versions, missing history for pending/terminal statuses, unexpected history for earlier statuses, and CEO decision or pending sign-off states that disagree with the current revision status. A frozen revision is accepted only with an approved CEO decision.
- Added API/BFF regression sources and the OpenAPI schema. No tests, formatting, static analysis, typecheck, build, contract validation, or browser walkthrough were run for this source checkpoint. No action policy, appointment rule, distinct-actor check, external email, freeze, Tender read, or history export changed. D-05 remains open.

## 2026-11-12 CEO signer-overlap capability projection checkpoint

- The project-scoped pending CEO queue and exact revision-history projection retain visibility for a CEO customer account that also signed that revision, while returning `false` for both CEO action capabilities. Distinct CEO accounts with the current discipline grants continue to receive the matching approve/reject capabilities. The CEO command's existing in-transaction signer/decider separation check is unchanged; project, discipline, version, localization, and OpenAPI contracts are unchanged.
- API and Web regression sources cover the visible/non-actionable signer-overlap case and the existing separate-CEO actionable case. The Web queue parser now accepts a visible item with both action flags false and renders actions only from the validated flags. No tests, lint, typecheck, build, database, browser, or contract-validation command was run; syntax parsing and `git diff --check` are the only allowed checks. D-05 remains open pending the coordinated bulk pass, independent review, and Owner acceptance.

## 2026-11-09 implementation checkpoint

- Added `design-owner-ceo` to the local preview role allowlist and shared role type, matching the existing deterministic synthetic account, grant, and English/Arabic labels.
- Extended preview-login regression sources to cover the CEO role and verify that the browser sends only the role identifier to the same-origin BFF.
- No seeder, test, lint, typecheck, build, or browser command was run; all checks remain deferred to the project bulk pass. D-05 remains open.
