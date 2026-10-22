# Independent verification — 2026-10-23

## Artifact and boundary

Branch `codex/pl-01-identity-project-contracts` was at accepted PL-00 base `020840510df47c5e7d1f18cf0f50228c2b2ed799` with uncommitted PL-01 files and no remote when verification began. The implementation handoff's `cde337b` commit was not present in this checkout. This verifier preserved the working tree, corrected only the owned contracts/spec files, and produced a local feature commit. The full SHA and final clean state are reported from Git after commit.

The legacy v1 schema is byte-identical to the accepted `scope-grant.schema.json` at the base. The foundation manifest and fixture are unchanged. The original schema path contains the sole canonical v2 grant model; the new fixture rejects the v1 shape. Every schema is compiled, and both fixture suites are exercised.

## Source criterion evidence

| Source | Implemented in this slice | Remaining boundary |
| --- | --- | --- |
| BA-C01 AC3–4; DEC-24 | One-company customer users; C1 has separate Design and Execution appointment references; PlatformPrincipal is distinct; cross-company reads need explicit scope and relevant relationship. | Account creation, unique real-world organisation identity, UI and API denial are not implemented. |
| BA-C02 AC2–5 | Explicit complete Company/Project/Tender/Contract grants with user, company, role, action, discipline, phase, record-state, grantor, versions and effective range; whole-grant read checks; absent/expired/revoked/stale and tuple-mixing examples. | Grant commands, audit history, server time, record-state code catalogue, equality at time boundaries, and live revocation races remain open. |
| BA-C02 AC6–7; DEC-24 | Billing capability is outside project roles; billing and platform project-content reads are denied by fixture derivation. Own-recommendation duty denial is a labelled mutation contract example only. | No approval/duty evaluator, attempted-action audit, or transactional effect check exists. |
| BA-C03 AC1–2/AC6 | K1/K2 rival contract facts; A can read/list/count only K1, Owner lists both, Execution Consultant's exact K1 appointment and grant permit K1 across company, and revoked G1 does not defeat independently valid G2. Source references and visible counts are derived from the fixed corpus. | Bids/files/IR/IPC/search/export and subscriptions require later contracts and runtime checks. |
| BA-C09 AC3–4 | P1 Design read needs a matching named-user Architectural grant plus an effective Design appointment; P2 lacks the appointment; Structural/P1 lacks the matching grant. | Design workspace API/UI and appointment lifecycle commands remain unimplemented. |

The fixture contains 5 companies, 8 customer users, 1 separate platform principal, 10 grants, 14 snapshots and 22 scenarios: 20 checked reference reads and 2 mutation contract examples. All read examples declare zero business transitions and zero committed business events. These declarations are contract data, not an observed transaction.

## Adversarial corrections

The initial 12 tests passed while the checker accepted a flipped read outcome and had no filtered own-contract list. Six focused regressions were observed red before correction. The verifier added a limited read derivation using one complete current grant, exact parent/relationship and appointment facts, fixed list/count/detail/source-reference comparison, and explicit read/mutation labels. It also added an Execution Consultant K1 example, independent revoked-plus-valid grant example, explicit billing capability, distinct synthetic grantors, record-state restriction, source-reference uniqueness, role/company compatibility and status/settings schemas that do not freeze unresolved lifecycle/default values.

## Commands and limits

- `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs`: 33 passed, 0 failed (6 existing foundation tests; 27 identity/project tests).
- `/opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs`: exit 0; foundation and identity-project suites passed.
- `git diff --check` and staged diff check: exit 0.
- Legacy schema byte comparison and unchanged foundation fixture/manifest: passed.

The reference read checker is deliberately limited to the fixture's four read action names and relationship facts. It does not establish production authorization or choose HTTP concealment, unrestricted inheritance, effective-time equality, exact lifecycle/state codes, grant-mutation rules, JWT parameters, SQL policies, cache invalidation, concurrency, audit/outbox or mixed-export behavior. Full PL-01 remains In progress; no G0 or source story is accepted by these checks.
