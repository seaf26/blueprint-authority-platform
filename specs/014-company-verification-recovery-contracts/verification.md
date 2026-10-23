# PL-01 company verification/recovery — implementation evidence

## Boundary

- Accepted base: `dd162d43b4116a000705097daf177265294fa84f`.
- Branch: `feature/pl-01-company-verification-recovery-contracts`.
- Verified implementation SHA: `c66868177ea802aa0ce35b9394d5d14e6babe89a`.
- Scope: additive company-case schemas/fixture/evaluator/tests, standalone and
  aggregate OpenAPI registrations, README and spec evidence only.

## Checks

| Check | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-company-verification-recovery.test.mjs` | 6/6 passed. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | 262/262 passed, 0 failed. |
| Thirteen standalone Node validators, including the new company verification/recovery validator and aggregate validator | 13/13 exited 0. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | Eight documents valid. One inherited `operation-4xx-response` warning remains on the aggregate health route; no new warning. Redocly also printed its 2.70.0 update notice. |
| Aggregate operation comparison | 56 aggregate operations: 53 accepted prior operations, plus three company-verification/recovery operations. `validate-phase-integration.mjs` bundles and compares each standalone operation's ID, request and responses to the aggregate. |
| `git diff --check` | Passed. |
| Accepted schema/fixture comparison from `dd162d43b4116a000705097daf177265294fa84f` | No tracked accepted schema or fixture changed; only the three new company verification/recovery schema/fixture artifacts are untracked additions before commit. |
| Listener check | No task-owned Node listener. |

The evidence-only follow-up commit records this verified candidate without
changing the validated contracts.

## Limits

Synthetic facts prove no live authority, storage, JWT/session invalidation,
transaction/concurrency, delivery, evidence collection, legal validity,
staffing, retention, provider configuration, account action, payment or UI
behavior. No production action is part of this candidate.
