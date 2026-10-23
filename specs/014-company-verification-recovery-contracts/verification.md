# Spec 014 — independent verification evidence

## Revisions and scope

- Accepted base: `dd162d43b4116a000705097daf177265294fa84f`.
- Reviewed candidate: `1b7261e55043ffddd3723f8c261912d06666851a` (original implementation `c66868177ea802aa0ce35b9394d5d14e6babe89a`).
- Verified corrected code: `b88d6eaf0a17260ad4865e521b68fa3637b3f75b` on `feature/pl-01-company-verification-recovery-contracts`.
- This evidence file and the final task checklist are a separate documentation-only follow-up. No push, main merge, deployment, provider action, real account action or browser server was performed by the verifier.

## Fresh Node 22 gates on the corrected code

Runtime: `/opt/homebrew/opt/node@22/bin/node --version` → `v22.23.2`.

The final gates used these commands from the repository root (the cumulative
command's TAP output was tailed with `pipefail` set after the full run):

```sh
/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-company-verification-recovery.test.mjs
/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs
count=0; while IFS= read -r script; do /opt/homebrew/opt/node@22/bin/node "$script" || exit 1; count=$((count + 1)); done < <(rg --files contracts/scripts -g 'validate-*.mjs' | rg -v '\.test\.mjs$' | sort); printf 'Standalone validators: %s passed\n' "$count"
/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs
git diff --name-status dd162d43b4116a000705097daf177265294fa84f -- contracts/schemas contracts/fixtures
git diff --check
```

| Command / comparison | Verified result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-company-verification-recovery.test.mjs` | 14/14 focused tests passed, 0 failed. These 14 are included in the cumulative run. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | 270/270 tests passed, 0 failed, 0 skipped. |
| Node 22 loop over `rg --files contracts/scripts -g 'validate-*.mjs'` filtered to non-test files and sorted | 13/13 standalone validators exited 0, including the new company-case, aggregate and phase-integration validators. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | Eight public documents valid. One inherited `operation-4xx-response` warning on aggregate `/api/v1/health`; zero new warnings. The CLI also printed its 2.70.0 update notice. |
| Redocly dereferenced aggregate and company standalone bundles | 66 aggregate operations and 66 unique IDs; 13 company-case operations and 13 unique IDs. `validate-phase-integration.mjs` compares each standalone operation's path, ID, request and responses against the aggregate. |
| `git diff --name-status dd162d43b4116a000705097daf177265294fa84f -- contracts/schemas contracts/fixtures` | Only the three new spec-014 schema/fixture files are added. Every accepted schema and fixture remains byte-identical to the base. |
| `git diff --check` and staged diff check | Exit 0; no whitespace errors. |
| `git status --short --branch` after the code commit | Clean branch at the verified code SHA before this documentation-only follow-up. |
| Listener check | No task-owned server was started; no task-owned listener or cleanup remains. |

The first lint pass found 47 new warnings from a conditional `CaseRequest` schema. The verified code replaced it with four closed `oneOf` variants. The final lint run reported only the inherited health warning.

## Confirmed findings corrected

1. The candidate execution path trusted caller flags for compromise credibility and existing-admin state, skipped source-derived evidence/review/approval/recipient checks, and appended company membership during same-person recovery. The corrected evaluator derives proof, active administrators, acceptance and exact effects from case, company, account, destination, hold and authority facts.
2. Company, person and mandate claims now have exact protected source/version/checksum pins. A verified company identity key and a generic independently corroborated nominator authority chain are required for first/replacement cases; same-person recovery needs established-person proof without a fresh nomination. Case/evidence/destination fingerprints block silent source swaps and material changes.
3. Trusted human IDs enforce independent verifier and approver across accounts. Verification checks current scoped authority at review and pins that historical authority; approval and first execution recheck current scoped approver/executor authority. A third human is not required merely to execute. Case, protected evidence and committed-outcome reads have separate current disclosure checks.
4. The first-admin effect distinguishes a newly verified company candidate from an existing verified company, ensures unique identity/no existing administrator/no cross-company membership, and applies only the fixture's exact `invite-company-user` capability. The full administrator entitlement catalogue remains open. Replacement uses a new named account; same-person recovery and hold release preserve former identity, revoked-grant history, unrelated restrictions and subscription state.
5. A corroborated targeted hold can commit under separate responder authority before recovery approval. It records Next.js session, API refresh, reset/recovery and pending-activation review obligations. A report alone does not hold, and closure or overdue review does not lift a hold. Release requires a separate reviewed, independently approved remediation case.
6. A successful synthetic CAS commit records one correlated audit/outbox pair and receipt. Stale or forged effects are rejected in the fixture simulation. A completed retry checks current disclosure authority and returns the stored outcome despite consumed first-execution preconditions; denial and rollback create no success effect. Runtime database concurrency remains unproved.
7. Protected transport expanded from three generic operations to 13 explicit report/request/evidence/acceptance/review/decision/apply/contain/release/read/close operations. Source-derived request and response examples validate against the standalone schema and aggregate comparison. Safe reason codes keep private free text, original evidence, credentials and recovery secrets out of audit, outbox and HTTP response shapes.

## Attribution and remaining gates

Specific two-human, evidence, first-account, containment and exact-case rules come from approved PL-01.4A/B. BA-C01 AC2/4, BA-C02 AC3–7, BA-C03 AC6, BA-C04 AC1–3 and DEC-24 remain inherited or partial compatibility boundaries; this slice does not complete those stories or PL-01.

Synthetic fixtures do not prove real company/legal authority, staffing/backups, accepted jurisdictional proof sources, containment indicators, response/expiry/retention values, complete initial admin entitlements, JWT/session revocation, SQL transaction isolation, durable idempotency, delivery or provider behavior. Ordinary reset transport, additional protected-admin/sole-admin business-role cases, appointment/departure/reassignment and company-event Communications consumption remain separate contracts. Seaf's review of the final verified branch tip is the next acceptance point.
