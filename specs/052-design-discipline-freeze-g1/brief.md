# Design discipline freeze and tender readiness

## D-05 / BA-D13 partial unfreeze checkpoint — 2026-10-26

- **Owned files:** Design freeze/unfreeze API module and migrations, Tender publication regression coverage, Design/Tender OpenAPI and fixture/validator surfaces, and the authenticated dashboard readiness action.
- **Starting revision:** `eacc924a9a18b895b1e87480dfb3854ac8e0a690` on `feature/dashboard-login-action-gates`; the existing dirty and untracked workcopy is preserved.
- **Required contracts and checks:** current project-scoped Owner CEO grant, approved action-execution guard, end-exclusive grant validity, idempotent command receipts, immutable prior freeze and Tender pins; focused API/Tender tests, Pint, PHPStan, contract/OpenAPI validation, web tests/typecheck/lint/build, migration smoke where feasible, and `git diff --check`.
- **Dependencies:** Tender remains the authoritative publication boundary. New publication must recheck all five current Design freeze references inside its transaction; historical Tender snapshots remain immutable. MySQL locking/deadlock behaviour requires a separately configured MySQL environment.
- **Scope:** this implements only formal prepublication unfreeze for BA-D13 AC4. D-05 remains partial and requires fresh independent verification and Owner review.

## Outcome

Allow an authorized Owner CEO or appointed Consultant Project Director to freeze one complete Design discipline package only when every registered drawing has an approved exact revision with controlled evidence and every Major comment is Closed. Readiness is derived from the five required frozen packages: Architectural, Structural, MEP, Low Current, and Civil.

## Rules

- Freeze evaluates the server-owned complete drawing register; the request cannot submit a partial membership list.
- The frozen package stores exact drawing, revision, business-version, and controlled FileVersion IDs.
- Freeze commands are idempotent and bind the command ID to the actor and request fingerprint.
- Stale package versions fail. A repeated freeze fails without creating another snapshot.
- While frozen, a discipline cannot accept a new drawing or revision reservation/evidence; the package row is locked in the mutation transaction to serialize changes against freeze.
- Blocked attempts return the exact unresolved drawing/comment references and create no package mutation, audit, command receipt, or event.
- A freeze writes the package state, immutable freeze snapshot, command receipt, audit record, and transactional outbox event in one database transaction.
- Tender readiness is a read-only scoped projection. Tender publication rechecks all five current frozen references at its own commit boundary.
- Formal unfreeze is limited to the current Design package state. It does not infer whether a Tender exists or grant runtime access to historic Tender snapshots.

## API surface

- `POST /api/v1/projects/{projectId}/design/disciplines/{discipline}/commands/freeze`
- `POST /api/v1/projects/{projectId}/design/disciplines/{discipline}/commands/unfreeze`
- `GET /api/v1/projects/{projectId}/design/tender-readiness`
- `POST /api/v1/projects/{projectId}/tenders/commands/publish`

## Acceptance evidence

- Authorized exact package freeze returns the committed package versions and produces the immutable snapshot, audit, and outbox record.
- Non-approved current revision and any non-Closed Major comment are returned as blockers and leave state unchanged.
- All five freeze snapshots produce a ready projection containing exactly five current references; missing/unfrozen packages list their discipline.
- Owner CEO and appointed Consultant Project Director access, unauthorized access, stale versions, target mismatch, duplicate command replay/conflict, and already-frozen state are covered.
- Laravel tests, static analysis, formatting, API contract validation, OpenAPI lint, and migration fresh/rollback/reapply pass locally.

## Limits

- This slice does not implement runtime reads of historic Tender snapshots after an unfreeze.
- SQLite test evidence does not replace the planned MySQL integration gate.
- Browser/dashboard workflow and production/provider behavior are not claimed complete.
