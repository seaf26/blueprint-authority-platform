# Tasks — Scoped Redis projection for permitted projects

- [x] Inspect current Identity project-list flow, grant source and Redis-capable CI setup.
- [x] Record file ownership, source authority, cache safety boundary and checks.
- [x] Add a failing integration regression: repeated list read uses Redis; grant source is queried again; revocation immediately removes the project. (Confirmed red before implementation.)
- [x] Implement a scoped, versioned cache key and short-lived projection with MySQL fallback when Redis is unavailable.
- [x] Run focused DBngin MySQL+Redis tests, Identity checks, PHPStan/Pint and relevant contract checks.
- [x] Record exact evidence and remaining PL-14 scope; keep owner acceptance open.
- [ ] Owner end review and acceptance. No story is marked done.
