# Blueprint Authority Constitution

## Core Principles

### I. Approved contracts before behavior

Owner-approved decisions and acceptance criteria govern product behavior. Versioned repository contracts implement those decisions; neither a prototype nor a UI demo may weaken them. Unresolved lifecycle, JWT, commercial, signature, or provider choices remain explicit rather than guessed.

### II. Bounded modular ownership

MySQL is authoritative. Laravel modules publish explicit interfaces/DTOs, services own transactions, repositories issue scoped/locked persistence, and policies use current access. A module never writes another module's tables. Redis only accelerates correctly scoped queues and projections.

### III. Test-first, version-aware evidence

New production behavior starts with a focused failing test and ends with fresh, proportionate checks. Contract/fixture changes validate schemas, fixed clocks, source decisions, allowed paths, denied paths, and forbidden effects. Sensitive changes preserve exact versions, audit, and transactional outbox intent.

### IV. One shared interface and presentation system

`contracts/` is the shared source for API/event/fixture vocabulary. The web application consumes accepted contracts and reuses the adopted shell, semantic theme tokens, and shared components. Sample data is labelled, and no client-side demo screen represents authentication or authority.

### V. Small, reversible delivery

Prefer native Laravel/Next.js capabilities and the smallest correct change. Lock dependencies and pin the Node 22+ runtime for the adopted web lockfile. No remote publication, merge to main, deployment, provider activation, or production mutation occurs without direct owner approval.

## Foundation constraints

This foundation is not the full five-phase platform. It uses synthetic fixtures only and records the Laravel/MySQL, Redis, Next.js, and proposed CI boundaries. The next live slice waits on accepted identity and project contracts. The adopted web package uses its upstream npm lockfile as a documented exception to the default pnpm scaffold policy.

## Development and review

Follow lean Spec Kit flow: specification, plan, tasks, implementation, and proportional verification. Notion remains the task/progress owner. CI configuration is proposed until an actual hosted run exists. A fresh verifier and Seaf's review of the exact result are required before Done.

## Governance
This constitution guides repository practice beneath the root operating contract and current owner direction. Amend it through an explicit versioned change with task evidence; any change that weakens owner gates is invalid. Reviews check contract ownership, scope/authority boundaries, dependency locks, and fresh verification evidence.

**Version**: 0.1.0 | **Ratified**: 2026-10-22 | **Last Amended**: 2026-10-22
