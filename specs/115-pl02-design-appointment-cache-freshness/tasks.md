# Tasks

- [x] Confirm `ListPermittedProjects` owns the cache-hit recheck and the Design reader's `effective_from <= now < effective_until` authority semantics.
- [x] Recheck current Design appointment validity before returning cached Design-scoped project entries; bypass stale projections through the ordinary miss path.
- [x] Add synthetic cache-primed non-active `ended` appointment and expiry regression cases with the grant unchanged.
- [x] Add cache-primed Execution-appointment substitution coverage using the accepted current `active` row shape and valid contract prerequisite; after the Design appointment reaches the existing non-active `ended` state, the identical Design list remains empty with the grant unchanged.
- [ ] Preserve API shape, accepted contracts/fixtures/pins, and unrelated worktree changes.
- [ ] Run focused and bulk API verification only after the coding phase.
