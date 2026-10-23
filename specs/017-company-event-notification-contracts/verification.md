# Verification: company event notification contracts

## Scope and source traceability

Accepted base: `18dc5999beb00db5b18eb360b81f71cf0f2951e1`.
Branch: `feature/pl-01-company-event-notification-contracts`.

| Producer family | Committed source used | Adapter proof |
| --- | --- | --- |
| Access delegation | `INVITATION-CREATE-VALID` | `deriveCommittedEffect` supplies the exact audit/outbox/receipt triplet. There is no access commit simulator, so the proof stops at comparing the synthetic historical evidence with that derivation. |
| Company recovery | `command:case-containment` | `deriveCommittedEffect` followed by `commitDerivedEffect`. |
| First administrator | `command:activate:owner-a` | `deriveFirstAdministratorEffect` followed by `commitFirstAdministratorEffect`. Its capabilities/scopes/evidence remain only in the preserved source body, not the public notice projection. |
| Session | `ADMIN-ALLOW` and `INVALIDATE-ALLOW` | `deriveProtectedAdministrationEffect` / `commitProtectedAdministrationEffect` and `deriveInvalidationEffect` / `commitInvalidationEffect`; invalidation has no company ID, so an explicit supplied, versioned company mapping is required. |

## Focused evidence so far

The initial focused test was observed RED because `validate-company-event-notification.mjs` did not exist (Node 22 returned `ERR_MODULE_NOT_FOUND`, exit 1). After the adapter was added, `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-company-event-notification.test.mjs` returned exit 0 with 8/8 tests. The tests exercise actual producer derivations, same raw ID across producers, changed source payload fingerprints, forged access evidence, required unresolved route preservation, current ordinary/content filtering, safe held-person warning, duplicate notices, foreign checkpoint fingerprints and acceptance-uncertain retry rejection.

## Final local gates (Node 22.23.2)

| Exact command | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-company-event-notification.test.mjs` | Exit 0; 9/9 focused tests, 0 failures. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-company-event-notification.mjs` | Exit 0; committed producer provenance, current safe routing, checkpoints and channel outcomes coherent. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs` | Exit 0; aggregate contract validation passed. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-phase-integration.mjs` | Exit 0; phase integration passed. |
| `PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi --prefix contracts` | Exit 0; all nine public documents linted. The existing health operation 4XX warning and Redocly update notice remain. |
| `git diff --exit-code 18dc5999beb00db5b18eb360b81f71cf0f2951e1 -- contracts/openapi docs/baseline/source-manifest.md` | Exit 0; accepted public OpenAPI and source manifest unchanged. |
| `rg -n '^\\s+operationId:' contracts/openapi -g '*.yaml' \| wc -l` | 68 aggregate operations. |
| `git diff --check` | Exit 0; no whitespace errors. |
| `lsof -nP -iTCP -sTCP:LISTEN \| rg 'blueprint\|node\|php'` | No matching listener; no server was started. |

One final cumulative run was captured without rerunning for counts:
`/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs > /tmp/blueprint-company-event-master-final.tap 2>&1`. It returned exit 0 with 324/324 tests passing, 0 failures, 0 skipped and a TAP duration of 110558.675375 ms. The final summary was read from that log.

## Limits

This is a synthetic contract adapter, not a provider, recipient directory, destination-verification service, queue lease, database transaction, live authorisation check, or browser test. The adapter verifies historical committed evidence; operational retry reads that recorded evidence and never re-runs a producer mutation or consumes an original approval. It does not prove live SQL concurrency, provider delivery, runtime authentication, or browser disclosure behaviour.
