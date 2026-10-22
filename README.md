# Blueprint Authority Platform

Foundation repository for the approved Blueprint Authority modular monolith. It is a local, feature-branch baseline—not a release, deployment, completed authentication flow, or business-workflow implementation.

## Layout

- `apps/api`: Laravel API, MySQL authority, Redis queue/projection boundary.
- `apps/web`: pinned upstream Next.js dashboard shell; its sample content remains visibly non-production.
- `contracts`: versioned API, event, and synthetic fixture contracts.
- `specs/001-foundation`: lean implementation specification, plan, and bounded tasks.
- `docs/baseline`: source, environment, and prior-state evidence.

## Local checks

Run the exact commands from `docs/baseline/runbook.md`. No real provider, credential, commercial default, deployment, or production data is included.

## Scope boundary

The next product slice is sign-in → permitted projects → project detail after the identity and project contracts are accepted. JWT package/profile/session details, all five phase workflows, external providers, legal-signature effect, and commercial configuration remain deliberately unresolved.
