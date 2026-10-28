# Verification: session/protected-administration contracts

## Scope and authority

Accepted base: e2a7adacffb1bdab546ea28455cd7ffd58f6d2ad. Independently reviewed candidate: 81879575e963481b7dfc61d2b6d7f407fec2a683. Branch: feature/pl-01-session-protected-admin-contracts.

This is an additive, internal, synthetic contract slice. The accepted nine OpenAPI documents, 68 aggregate operations, previous schemas/fixtures/tests, apps, dependencies, lockfiles and CI were not changed.

| Approved source | Derived contract proof |
| --- | --- |
| [IA-01 §§5–6](https://app.notion.com/p/400364308dec8120b956e447c7b942d8) | Trusted validation is tied to configured key/algorithm/issuer/audience/claims, an explicitly accepted evidence version, purpose, mapped principal/company, current session/account and supplied clock. An old unexpired token fails after targeted session invalidation. |
| [Shared permissions §§4.1–5](https://app.notion.com/p/401364308dec81bb8b60cbd5b3dc2a65) | The existing /me fixture/schema seam receives derived identity and authentication state. The accepted derivePermittedProjectIds runs after authentication; actual grant revocation and Consultant appointment end deny dependent reads, while an independent complete Owner grant remains usable. |
| [Access delegation §§3,6](https://app.notion.com/p/401364308dec81dc966cd6b297021f18) and [role matrix §§4–5](https://app.notion.com/p/401364308dec8176b750e7d3894f28b9) | Fresh proof and current independent company-side approver authority bind exact actor/session/action/company/target/capability/duty record and source versions. The accepted deriveCapabilityDecision checks current delegation, target eligibility, duty conflict, self-expansion and last-admin safeguard. Ordinary company approval does not use the first-admin platform-reviewer workflow. |
| [Company verification/recovery §§2–5](https://app.notion.com/p/401364308dec813191dacfcb51ba21bd) | Trusted, time-bound logout/reset/containment sources authorise only exact session IDs and versions. Commit re-derives effects; audit, outbox and receipt bind cause and targets. Completed protected retry requires current same-person disclosure access and returns its stored result without repeating first-execution proof checks or effects. |

## Independent findings corrected

1. A fresh-authentication proof could authenticate an ordinary read. Purpose separation now denies it. Policy version acceptance is explicit, including a rollover that retains an older evidence version without logging out every session. Missing policy fields, wrong key/algorithm/issuer/audience, expired/revoked evidence and exact time boundaries fail closed.
2. /me previously substituted a fixed Owner specimen for another principal. The bridge now derives mapped public identity/company, validates the accepted response schema, and denies foreign/stale snapshots or duplicate/out-of-date person/company mappings. The mapping pins the synthetic administrator human ID rather than inferring identity from labels.
3. Approval and fresh evidence lacked actor/session/source intent binding. Current approver authority, account/profile/entitlement/company, duty lineage and relevant source versions are rechecked before the accepted capability decision and at commit. An absent current target or approver snapshot no longer falls back to the historical specimen.
4. Invalidation reused an unrelated protected-admin result as its cause. Separate trusted logout, verified-reset and approved-containment facts now bind exact sessions and source versions. A two-session reset leaves another person's session untouched; single-session logout leaves the same person's other session active. Commit changes only named session status/version plus matching audit/outbox/receipt records.
5. Stored replay now checks a separately supplied current disclosure session, unchanged intent fingerprint and stored record integrity. It does not rerun expired/revoked first-execution approval or fresh-proof conditions; changed intent and foreign disclosure still deny.

The missing-current-snapshot regression was observed RED: /opt/homebrew/opt/node@22/bin/node --test --test-name-pattern='current approval, delegation' contracts/scripts/validate-session-protected-admin.test.mjs returned exit 1 (200 !== 403, case 9). After the source-snapshot guard, the same command returned exit 0 (1/1). The initial independent focused run also failed RED with the missing deriveCurrentUserResponse export; it is present in the final bridge. The implementation-stage 8/8 focused result is superseded below.

## Final local gates (Node 22.23.2)

| Exact command | Result |
| --- | --- |
| /opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-session-protected-admin.test.mjs | Exit 0; 18/18 focused tests, 0 failures. Captured in /tmp/blueprint-session-focused-final.tap. |
| /opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-session-protected-admin.mjs | Exit 0; trusted fixture and accepted-guard validation passed. |
| /opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-contracts.mjs | Exit 0; all contract validators and all-five integration fixture coherent. |
| /opt/homebrew/opt/node@22/bin/node contracts/scripts/validate-phase-integration.mjs | Exit 0; phase integration passed. |
| PATH=/opt/homebrew/opt/node@22/bin:$PATH npm run lint:openapi --prefix contracts | Exit 0; nine public documents passed. One existing health operation 4XX-response warning and Redocly update notice remain. |
| git diff --exit-code e2a7adacffb1bdab546ea28455cd7ffd58f6d2ad -- contracts/openapi docs/baseline/source-manifest.md | Exit 0; accepted OpenAPI and source manifest unchanged. |
| rg -n '^\s+operationId:' contracts/openapi -g '*.yaml' \| wc -l | 68 operations. |
| git diff --check | Exit 0; no whitespace errors. |
| lsof -nP -iTCP -sTCP:LISTEN (filter: blueprint, node, php) | Header only; no matched listener. No server was started. |

After all code/review fixes, the single final master run used /opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs with stdout/stderr captured in /tmp/blueprint-session-master-final.tap. It completed exit 0 with 315/315 tests, 0 failures, 0 skipped and a 110709.292 ms TAP duration. The final summary was read from that log; no count-recovery rerun was needed.

## Limits and pending gates

The trusted adapter result and case sources are explicitly synthetic. This slice proves decision/evidence consumption, not JWT cryptography, live login, refresh/rotation, browser cookie/CSRF enforcement, credential/reset issuance, approval issuance, runtime database transactions or concurrent race safety. Fixture policy windows and values are examples, not production defaults. Logout family scope, entitlement after subscription expiry and departure/reassignment remain undecided. Protected administration records an authorisation effect; it does not implement a full privilege-mutation protocol. The accepted API validator has no separately exported /me evaluator, so the bridge uses its existing fixture/schema seam without changing a public operation.

No confirmed in-scope local finding remains after these gates. Publication, exact-commit hosted api/contracts/web checks and Seaf's acceptance remain for the coordinating chat. No push, PR, merge or deployment was performed here.
