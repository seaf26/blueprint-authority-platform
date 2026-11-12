# API instructions

## Task brief and ownership

Read the root `AGENTS.md`, the relevant contract, and the task brief before editing. Own API module files only; do not write another module's tables. Add regression coverage with new behavior and record verification evidence. Under the standing development authorization, do not wait for per-task owner review; a task can be Done after its full criteria, independent review, and required coordinated checks pass.

## Laravel modular-monolith rules

Controllers validate and translate HTTP only. Policies evaluate current actor, company/project/contract scope, grant state, entitlement, and duty separation. Services own a named use case and its transaction. Repositories expose explicit scoped queries, locks, and persistence—not universal CRUD. Publish interfaces/DTOs for module boundaries; do not import a foreign module's internal model or write its table. State change, audit, and outbox commit together; deferred effects run after commit.

## Current authority and safety

MySQL is authoritative. Redis is only for properly scoped projections/queues. Validate token/session claims and current database authorization on protected paths; claims never freeze mutable permissions. JWT/provider/session choices are not implemented by this foundation. Do not invent lifecycle, pricing, signature, appointment, or provider rules.

## Checks

Add tests alongside new behavior. Defer the coordinated API/MySQL, Pint, and PHPStan verification until the coding batch is complete, unless a local check is needed to diagnose a concrete implementation issue. Use the disposable isolated database where configured, report failures honestly, and leave no listener or transient container behind.
