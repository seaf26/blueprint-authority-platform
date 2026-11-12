# Implementation plan

1. Recheck cached Design-scoped entries in `ListPermittedProjects`, which owns the cache hit/miss decision; leave `PermittedProjectListProjectionCache` as a disposable store.
2. Keep the cached project identifiers as a projection only; if a Design-scoped entry fails `PermittedProjectAccess` at request time, bypass the projection and use the ordinary miss path. Preserve the reader's `effective_from <= now < effective_until` semantics.
3. Add synthetic cache-primed regressions for the existing non-active `ended` appointment state and expiry with the grant unchanged. Add the implemented Execution-does-not-satisfy-Design boundary using the accepted current `active` Execution appointment row shape and its valid contract prerequisite; after the Design appointment ends, the identical list remains empty.
4. Preserve response shape, existing grants, accepted fixtures/pins, and unrelated dirty cache changes.
5. Record focused and bulk checks for the later verification phase; run none during coding.

## Constraints

- Do not invent appointment lifecycle, role, inheritance, or time-boundary semantics.
- Do not change API/OpenAPI or accepted evidence.
- Preserve current dirty `ScopedGrantScope` and projection-invalidation edits.
