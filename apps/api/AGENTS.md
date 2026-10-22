# API instructions

## Task brief and ownership

Read the root `AGENTS.md`, the relevant contract, and the task brief before editing. Own API module files only; do not write another module's tables. Record exact command evidence at each checkpoint. Seaf must review the exact verified result before any task is marked Done.

## Laravel modular-monolith rules

Controllers validate and translate HTTP only. Policies evaluate current actor, company/project/contract scope, grant state, entitlement, and duty separation. Services own a named use case and its transaction. Repositories expose explicit scoped queries, locks, and persistence—not universal CRUD. Publish interfaces/DTOs for module boundaries; do not import a foreign module's internal model or write its table. State change, audit, and outbox commit together; deferred effects run after commit.

## Current authority and safety

MySQL is authoritative. Redis is only for properly scoped projections/queues. Validate token/session claims and current database authorization on protected paths; claims never freeze mutable permissions. JWT/provider/session choices are not implemented by this foundation. Do not invent lifecycle, pricing, signature, appointment, or provider rules.

## Checks

Use test-first for new behavior. Run Pint, PHPStan, focused and suite tests; exercise MySQL integration with a disposable isolated service where configured. Report failures honestly and leave no listener or transient container behind.
