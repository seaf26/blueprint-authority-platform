# PL-01 access delegation contracts — independent verification

## Revision and boundary

- Accepted base: `0fffd8df1226c6ebfd5c112375f198eec38eb146`.
- Branch: `feature/pl-01-access-delegation-contracts`.
- Candidate inspected: `859bedd69a402e601c8dd71130fef5a92bb5f840`
  (implementation `05b247fac5309a8307f48f7708429815e6208ec6`).
- Final verified **code** SHA: `fe205228dce7c34e06c4e960f9f4843f845e4e6e`.
  The subsequent evidence-only commit changes this record, not the verified
  contracts; its branch-tip SHA is supplied in the verifier handoff.
- Scope: additive access schemas/fixture/evaluator/tests, standalone and
  aggregate OpenAPI, and spec/README evidence. No runtime, UI, dependency,
  legacy schema/fixture, Communications consumer or delivery change.

## Fresh check results

| Check | Result |
| --- | --- |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-access-delegation.test.mjs` | 27/27 passed. |
| `/opt/homebrew/opt/node@22/bin/node --test contracts/scripts/validate-contracts.test.mjs` | 256/256 passed, 0 failed. |
| Twelve standalone validators (`validate-access-delegation`, `validate-api-contracts`, `validate-communications`, `validate-contracts-phase`, `validate-contracts`, `validate-design`, `validate-grant-discipline`, `validate-payments-closeout`, `validate-phase-integration`, `validate-site`, `validate-tender`, `validate-workflow-common`) | 12/12 exited 0. |
| `/opt/homebrew/opt/node@22/bin/node contracts/scripts/lint-openapi.mjs` | Seven public documents valid. One inherited health-route `operation-4xx-response` warning; no new access warning. Redocly printed its 2.70.0 update notice. |
| Aggregate OpenAPI check | 53 operations: 49 preceding operations plus four access-delegation operations. The integration validator compares each standalone operation's ID, request and responses to the aggregate. |
| `git diff --name-status` from the accepted base over `contracts/schemas` and `contracts/fixtures` | Only three additive access files; all preceding Identity, grant v1/v2/v3, workflow/event, Communications and phase schemas/fixtures remain byte-identical. |
| `git diff --check` and staged diff check | Passed. |

## Findings corrected

1. The initial evaluator accepted loose delegation authority and incomplete
   role/context facts. It now requires one current Owner administrator tuple
   for the exact target company, role and scope, verifies the project Owner,
   target membership, source relationship and the approved 26-role matrix,
   and blocks protected Owner Administrator changes. Company Owner CEO and
   Project Manager creation roles require verified organisational nomination.
   Dual-function Consultant companies use separate Design and Execution
   appointment facts.
2. Invitation issue and acceptance now use current own-company capability,
   named recipient proof, invitation state and expiry. Acceptance creates or
   reuses one company membership without a business grant; other-company
   membership conflicts. External nomination stays an own-company request.
3. Grant issue, narrowing and revocation bind target identity, effective
   interval, source history version and exact scope. Narrowing cannot expand
   actions or dates; revocation remains available for inactive targets. Exact
   committed-command replay and expired actor administration entitlement have
   unresolved responses or decisions and emit no duplicate success effects.
4. Committed audit records now carry actor, target, supplied reason, previous
   and next scope, effect time and source version. The outbox event shares the
   command, source and scope; company invitation events carry no fabricated
   project ID. Denied commands have no committed audit or outbox effect.
5. Four standalone HTTP operations, including acceptance, have source-derived
   request/response examples. The grant command requires a reason and
   operation-specific fields; its public scopes are closed by kind. Aggregate
   registration includes the fourth operation. The accepted v3 Design read
   helper is evaluated after an authorised grant change and with an independent
   supplied grant.

## Limits and review state

These synthetic checks do not establish live JWT/SQL authorization, atomic
transactions, concurrent acceptance, persisted retry semantics, invitation
transport or delivery, protected-admin approval, subscription-expiry policy,
Communications adaptation or UI behavior. No package install, push,
deployment, vault-memory or journal change was made during verification.

The verified contract slice is ready for Seaf review. PL-01 remains In
progress until Seaf accepts the bounded result.
