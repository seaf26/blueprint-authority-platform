# Verification: session/protected-administration contracts

## Revision and scope

- Accepted base: `e2a7adacffb1bdab546ea28455cd7ffd58f6d2ad`.
- Branch: `feature/pl-01-session-protected-admin-contracts`.
- New additive artifacts: closed session/proof schemas, labelled synthetic fixture,
  evaluator/tests, and this spec-kit record. Narrow integration registers one
  suite and documents it in `contracts/README.md`.
- No public route, OpenAPI document, dependency/lock, app, CI, or accepted
  fixture/schema was changed. The nine existing OpenAPI documents and their
  aggregate-operation guard remain unchanged.

## Red/green record

1. RED: `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-session-protected-admin.test.mjs`
   failed as intended with `ERR_MODULE_NOT_FOUND` for
   `validate-session-protected-admin.mjs`.
2. Additional `/me` bridge RED: the same command failed as intended because the
   evaluator had no `deriveCurrentUserAuthentication` export.
3. Final focused GREEN:
   `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-session-protected-admin.test.mjs`
   reported 8/8 passing tests (0 failures; 3.934s), including the accepted `/me`
   fixture/schema seam, project predicate, exact protected capability decision,
   replay, and exact-session invalidation.
4. Focused validator GREEN:
   `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-session-protected-admin.mjs`
   passed.

## Cumulative gates

- `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi --prefix contracts`
  passed for all 9 public documents. Redocly emitted only its existing health
  operation 4XX warning and its available-version notice; no Node 20 warning was
  present under Node 22.
- `PATH=/opt/homebrew/opt/node@22/bin:$PATH node contracts/scripts/validate-phase-integration.mjs`
  passed.
- `PATH=/opt/homebrew/opt/node@22/bin:$PATH node contracts/scripts/validate-contracts.mjs`
  passed, including session/protected administration and every existing suite.
- `git diff --exit-code e2a7adacffb1bdab546ea28455cd7ffd58f6d2ad -- contracts/openapi docs/baseline/source-manifest.md`
  passed: accepted public OpenAPI and compatibility-source manifest are unchanged.
- `git diff --check` passed.
- Listener check found no Blueprint/Node listener created by this work; no server
  was started.

## Final master-suite observation

`PATH=/opt/homebrew/opt/node@22/bin:$PATH node --test contracts/scripts/validate-contracts.test.mjs`
was started once after all code/review fixes. The desktop execution transport
detached after its 30-second window while the retained Node test process continued
and exited naturally roughly one minute later. Root confirmed the retained command
completed with exit code 0, but its 29,644-character TAP output exceeded the
available retrieval cap and did not return a final count to this worker. Per the
brief, it was **not rerun merely to recover output**. The final master count
therefore remains unobserved here; fresh verification must capture it before
acceptance. This is a reporting limitation, not a substitute for independent
verification.

## Limits still intentionally unresolved

The contract does not verify live JWT cryptography, credential validation,
browser cookie/CSRF enforcement, refresh rotation, token/freshness timings,
logout-family scope, approval issuance, entitlement-after-expiry behaviour, or
database concurrency. The accepted API validator has no exported `/me` decision
function, so the bridge validates its existing current-user fixture/schema seam
without changing its response payload or inventing a second evaluator.
