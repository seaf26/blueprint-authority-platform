# Blueprint Authority repository instructions

## Authority and task checkpoints

Use current owner-approved requirements and decisions first, then versioned contracts in this repository, then implementation detail. Preserve the root operating contract and never copy private vault material here. Before a task, record its short brief: task ID, owned files, required contracts, checks, current revision, and next dependency. At a checkpoint, record exact commands/results and unresolved decisions. A task is not Done until Seaf reviews the exact verified result; CI and agent review alone do not finish it.

## Ownership and architecture

`apps/api` owns HTTP translation, policies, services, repositories, migrations, and MySQL transactions. `apps/web` owns the Next.js shell and typed API presentation only. `contracts/` is the shared source of API/event/fixture shapes. Each module owns its tables; modules use published interfaces/DTOs and never write another module's tables. MySQL is authoritative; Redis is scoped projection/queue infrastructure, never an authorization authority. Keep controllers thin, policies current-actor scoped, services transactional, and repositories scoped/lock-aware. Never add unscoped CRUD or a cross-module table write.

## Current foundation limits

JWT package, session storage, token lifetimes, issuer/audience, refresh rotation, and identity profile behavior remain unselected. Do not claim demo authentication, fixtures, or sample data are live. Do not implement appointment/departure/signature proposals, commercial values, payment providers, or legal effects without a reviewed contract decision.

The adopted web source is locked with its upstream `package-lock.json`; this is an intentional npm exception to the default pnpm scaffold policy. Its current dependency set requires Node 22+, pinned in CI and the runbook.

## Verification and delivery gates

Use synthetic data only. Test allowed and denied scope paths, versions, transaction/outbox behavior, and relevant concurrency before asserting a feature. Lock dependencies; run format/static/API checks, contract validation, and web lint/type/build checks relevant to the change. CI YAML is only a proposed workflow until a hosted run exists. Never push, merge to main, deploy, activate a provider, or alter production without specific owner approval.
