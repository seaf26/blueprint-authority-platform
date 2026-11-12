# P-01 pending-event boundary checkpoint — 2026-11-08

## Brief and authority reviewed

- Task: P-01, safe non-financial checkpoint.
- Repository revision reviewed: `5470a1ddabdfa7f816a6e1d375bc1f9bcc1df6c3` on `feature/blueprint-completion`.
- Live task: P-01 / BA-PEN01 (`40036430-8dec-81dd-a48a-f510fda5e07b`), currently `Unverified`. Its done criterion requires owner-disclosed formula, grace, cap, liable party, and examples before bidding, with later change only through addendum/amendment.
- Versioned references reviewed: Penalties module review PEN-01 v1; `specs/009-payments-closeout-contracts`; `specs/141-site-consultant-sla-history`; current Site breach producer/reader and Contracts scope reader.

## Acceptance map and safe outcome

| Requirement | Checkpoint result |
| --- | --- |
| Disclosed, versioned P-01 rule before bidding | Not implemented: no approved runtime rule/version contract supplies formula, grace, cap, thresholds, or examples. |
| Pending review candidate with exact source/version, scope, actor, and immutable history | No Penalties candidate was created because no Penalties persistence, event type, policy, or audit contract currently exists. Existing Site breach facts remain the scoped immutable source record only. |
| Keep absent policy inputs inactive | Implemented at the web boundary: the existing Site breach projection now only exposes its documented immutable source facts and drops any unexpected candidate, formula, or amount fields. |
| No financial effect or automatic decision | Preserved: no charge, rate, formula, calculation, ledger/payment/retention update, deduction, reservation, or decision path was added. |

## Exact change

`loadConsultantSiteSlaBreaches` now reconstructs a closed allowlist for each returned Site breach: exact breach and inspection references/business versions, inspection facts, responsible company/account, timestamps, and an exact later grade fact. It no longer forwards arbitrary upstream properties.

The synthetic regression injects a pending-candidate object, proposed amount, and rule formula into an otherwise valid Site response, then verifies none are exposed by the BFF result. It uses synthetic identifiers and values only.

This is a read-only boundary hardening, not a Penalties workflow. Current authorization remains the existing exact-contract Owner-administrator read path; tenant/project/contract scoping, immutable Site breach history, actor provenance, and idempotent breach production are unchanged.

## Changed files

- `apps/web/src/server/auth/dashboard-data.mjs`
- `apps/web/scripts/site-consultant-sla-history.test.mjs`

## Contract and commercial boundary

No OpenAPI/schema/fixture/route change was made. The only available `penalty-event` shape is a synthetic Payments-closeout contract for reservation of an already approved event; it does not authorize P-01 candidate creation. The live P-01 acceptance and the Penalties review leave rule formula, grace, cap, thresholds, calendar, liability process, dispute, approval, and financial interfaces unresolved for runtime implementation.

## Verification state

- Regression added but deliberately not run, per task instruction.
- No database command, migration, test suite, API validation, or external action was run.
- `node --check apps/web/src/server/auth/dashboard-data.mjs` — passed.
- `node --check apps/web/scripts/site-consultant-sla-history.test.mjs` — passed.
- `git diff --check -- apps/web/src/server/auth/dashboard-data.mjs apps/web/scripts/site-consultant-sla-history.test.mjs` — passed.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-p01-pending-event-report.md` — passed (the expected untracked-file exit code was handled).

## Remaining work

P-01 is not complete. Before a Penalties pending-review record can be introduced, an owner-approved, versioned contract must define rule inputs, event identity, source/version relations, current scoped review authority, immutable audit/outbox shape, idempotency, and its explicit non-financial states. Financial eligibility, payment reservation/application, and any Consultant adjustment remain separate later work.
