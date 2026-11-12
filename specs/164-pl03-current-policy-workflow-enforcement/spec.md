# PL-03 — Current policy enforcement in Design dependency writes

## Checkpoint

- **Task:** PL-03 — scoped authorization must be enforced by real workflow services; implementation checkpoint, not task acceptance.
- **Current revision:** `5470a1d` on `feature/blueprint-completion`; implementation changes remain uncommitted in the preserved worktree.
- **Owner scope:** preserve the approved one-current-grant policy tuple throughout the Design dependency record command, including the period between the initial route/service precheck and the transactional write.
- **Owned files:**
  - `apps/api/app/Modules/Design/Services/DesignDependencyService.php`
  - `apps/api/tests/Feature/Design/DesignDependencyTest.php`
  - `specs/164-pl03-current-policy-workflow-enforcement/spec.md`
- **Source authority:** `specs/030-scoped-grant-runtime-enforcement/brief.md`, scoped-grant v2/v3 schemas, `ScopedAccessPolicy`, `CurrentCustomerAuthority`, the existing Design appointment model, and `CurrentActionExecutionGuard`.

## Exact acceptance for this checkpoint

1. A Design dependency can be recorded only when one *current* grant, together with its matching active Design appointment, satisfies the same actor, company, project, `design.dependency.record` permission, `consultant-project-director` role, Design phase, and both requested Design disciplines.
2. The transactional write re-resolves that policy and the proposed responsible person's current scoped workspace-read access before reading an idempotency receipt or writing a dependency, receipt, audit, or outbox event.
3. A grant that is revoked or narrowed after the initial precheck cannot be replaced by a different active grant that only supplies project scope and permission but lacks the required role, appointment, phase, or discipline. No write is produced in that case.
4. The existing action guard remains the current-time permission/scope and duty-separation guard. This change does not create a parallel authorization model or broaden any grant.

## Existing behavior and specific gap

`ScopedAccessPolicy` already evaluates the complete policy tuple against one current grant. `DesignDependencyService` performs that policy check before entering `CurrentActionExecutionGuard`; the guard then reloads current grants before executing the transaction. The generic action grant given to that guard deliberately holds only actor, company, permission, and project/contract scope. It does not carry the Design role, appointment, phase, Design disciplines, or record-state restrictions.

That leaves a race: a valid director grant can satisfy the initial policy check, be revoked or narrowed, and leave a second active grant that has the same permission and project scope but an ineligible role or restriction. The generic guard can admit the second grant and the transaction previously wrote without rechecking the complete workflow policy. The fix keeps the existing initial check and adds the same current policy/responsible-read check inside the write transaction before idempotency replay or persistence.

## Dependencies and synthetic preview data

- **Workflow dependencies:** authenticated user-to-customer-account mapping, active scoped grants, active Design appointment, `DesignWorkspaceAccess`, Design dependency repository, command receipt, audit, and outbox.
- **Synthetic regression records:** `DesignDependencyTest` creates an active synthetic Consultant Project Director, a responsible Consultant Discipline Engineer with workspace-read access, a synthetic Design project and active appointment, then introduces a second active same-project grant for the director account with the wrong role. During the command, the valid director grant is revoked after the initial precheck.
- **Preview roles:** no browser screen is changed. Local preview roles and credentials are not created or documented here.

## Deferred verification

Per the owner’s current batch instruction, no tests, lint, static analysis, contract validation, typecheck, build, migration, browser walkthrough, or commit is executed for this checkpoint. Bulk verification must run:

1. The Design dependency MySQL lifecycle suite, including the new cross-grant revocation race regression and no-write assertions.
2. Existing permitted, wrong-role, missing appointment, revoked-grant, responsible-read, idempotency, audit, and outbox journeys.
3. Scoped-grant contract and OpenAPI validation, plus broader API authorization tests for tenant isolation and guessed identifiers.
4. Authenticated English and Arabic browser review for the supported Design workflow once its screens are in the bulk walkthrough scope.

## Unresolved decisions and boundaries

- A generic `CurrentActionExecutionGuard` request format that carries every workflow-specific policy fact is not introduced here; each workflow must explicitly supply its server-known facts when it has a write-time race boundary.
- Grant management transport, public grant endpoints, provider setup, signing, email, payment effects, deployment, and production data are outside this checkpoint.
- PL-03 remains open until the deferred verification and owner review cover all required workflow integrations; this document does not change tracker status.
