# Specification: Foundation baseline

**Task coverage:** PL-00; scaffolding only for PL-01 and PL-10.
**Status:** implementation evidence required; not a task completion record.

## Purpose

Create an isolated, recoverable local baseline with a Laravel modular-monolith API, the approved pinned dashboard shell, versioned shared contracts, labelled synthetic fixtures, and reproducible checks. The next user journey is sign-in → permitted projects → project detail only after identity and project contracts are accepted.

## Acceptance boundary

1. Repository has safe ignore rules, an explicit source/license/environment/prior-state manifest, lockfiles, and a local feature commit.
2. API has a health boundary, native module-provider/container convention, MySQL/Redis/outbox foundation and scoped repository/policy interfaces—without a business workflow or unscoped CRUD.
3. Web preserves the licensed template shell/theme, removes credential echo behavior and analytics routes, and labels remaining sample content as non-production.
4. Contracts define shared envelope/scopes/events and fixed synthetic identity/project fixtures; executable validation rejects malformed fixtures and incomplete unresolved-decision labels.
5. Local API formatting/static/test, web lint/type/build, contract validation, and disposable MySQL/Redis bootstrap have current evidence. GitHub workflow files may be present but no hosted result is claimed.

## Explicit non-goals

No actual account or JWT flow; no Passport/package selection; no provider activation; no commercial defaults; no legal signature effect; no appointment/departure proposal; no full all-five-phase contract coverage; no remote push, merge, deployment, or completion status.
