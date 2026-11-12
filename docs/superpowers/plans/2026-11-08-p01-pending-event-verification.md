# P-01 pending-event projection verification — 2026-11-08

## Scope

Independent review of the P-01 source-projection hunk in `apps/web/src/server/auth/dashboard-data.mjs`, its regression in `apps/web/scripts/site-consultant-sla-history.test.mjs`, and `docs/superpowers/plans/2026-11-08-p01-pending-event-report.md`.

## Findings

- The BFF parses each source row, then builds a new object containing only the approved immutable Site SLA breach facts. Arbitrary upstream properties do not cross the projection.
- The returned `breach_ref` and `inspection_ref` retain record type, ID, and business version. Scope and actor provenance are represented by the persisted Site breach, with contract/project/version scope enforced by the API service and responsible company/account returned in the read projection.
- Existing accepted reads retain the expected cumulative breach history facts, including timestamps, current inspection state, responsibility, and any later exact-linked grade. Existing regression assertions cover the returned source references, grade, and actor account.
- The added synthetic regression supplies candidate-state, formula, and amount fields and checks that their values are absent from the returned BFF projection.
- The reviewed hunk adds no Penalties write, calculation, automatic decision, payment/retention deduction, reservation, or ledger update.
- The checkpoint report correctly states P-01 is incomplete and inactive pending an owner-approved disclosed rule/version contract. It records unresolved commercial and workflow inputs.

## Verification limits

- The regression was not run, per instruction.
- No tests, DB commands, builds, Notion, or Git mutations were performed.
- The containing source/test files have unrelated existing dirty changes. Review was limited to the specified projection, regression, and report.

## Checks

- `node --check apps/web/src/server/auth/dashboard-data.mjs` — passed.
- `node --check apps/web/scripts/site-consultant-sla-history.test.mjs` — passed.
- `git diff --check -- apps/web/src/server/auth/dashboard-data.mjs apps/web/scripts/site-consultant-sla-history.test.mjs` — passed.
- `git diff --no-index --check /dev/null docs/superpowers/plans/2026-11-08-p01-pending-event-verification.md` — passed (expected untracked-file exit handled).

## Conclusion

The reviewed source-projection change meets the requested fail-closed allowlist boundary. P-01 remains unimplemented and must not be marked complete based on this read-only projection safeguard.
