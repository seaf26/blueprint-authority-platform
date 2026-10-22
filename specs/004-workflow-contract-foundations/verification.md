# Workflow contract foundations verification

## Interface for phase owners

- Schema IDs: `https://blueprint-authority.local/contracts/workflow-common/v1`, `https://blueprint-authority.local/contracts/event-envelope/v2`, and `https://blueprint-authority.local/contracts/workflow-fixture/v1`.
- Shared `$defs`: `Uuid`, `OpaqueReference`, `PositiveVersion`, `ScopeRef`, `VersionSet`, `BusinessVersionRef`, `EvidenceRef`, `Command`, `ResultReference`, `ConsumerProgress`. `EvidenceRef` carries the application file-version ID, opaque storage-object version, checksum, scope and exact owning business revision. A command has no caller-provided actor, grant or state fields.
- Fixture interface: `validateWorkflowCommon({ overrideFixture?: object })` returns an array of errors; empty means the synthetic facts and expectations are coherent. The override is a shallow top-level merge, so pass a complete `transitions`, `events`, or `facts` value when replacing that key.
- Standalone check: `node contracts/scripts/validate-workflow-common.mjs`.
- Master check: `node contracts/scripts/validate-contracts.mjs`; master tests import `validate-workflow-common.test.mjs` explicitly.
- A phase event must select one closed v2 payload alternative; an untyped/open payload is invalid. Phase owners can add a new closed payload alternative and matching source-linked fixture case without changing the legacy v1 event contract.

Example for a phase owner:

```js
import { validateWorkflowCommon } from "./contracts/scripts/validate-workflow-common.mjs";
const errors = validateWorkflowCommon();
if (errors.length) throw new Error(errors.join("\n"));
```

A phase fixture should reference these `$id` values, add its own closed phase payload/case, and test both permitted and denied outcomes against supplied authoritative facts. The example validator is a contract fixture check, not a runtime policy implementation.

## Model boundary

The checks validate JSON shapes and derive fixture outcomes from synthetic facts. They are not transaction commits, retry storage, locking, storage-object validation, current-access policy, worker delivery, notification rendering, or production evidence.

## Required verification before handoff

Run with Node 22:

1. `node --test contracts/scripts/validate-contracts.test.mjs`
2. `node contracts/scripts/validate-contracts.mjs`
3. `npm run lint:openapi --prefix contracts`
4. `git diff --check`

Record exact command outputs, test count, branch/base relationship, and remaining gaps after a fresh verification worker reviews the implementation.

## Fresh verification checkpoint — 2026-10-23

Task brief: PL-01 shared workflow contract slice on `codex/pl-01-workflow-foundations`, based on Seaf-accepted `d3bfe661ca157e62fa32a22c3e2ab4597a92c0b0`; owned files are the three new workflow schemas, synthetic fixture, validator/tests, contract README, this spec folder, and one `.gitignore` entry for approved phase checkouts. The next dependency is five phase contract slices consuming this shared candidate after a clean verification commit. Seaf review of that exact commit remains pending.

Independent review corrected: partial evidence identity matching that accepted a forged `fileId`; missing project scope comparisons; completed retry disclosure before current grant check; a revoked example that did not exercise a completed retry; an unbound committed event/result; and a redelivery example classified as a fresh business commit. The fixture now supplies explicit issue pins and authoritative record/grant/file facts. Negative tests challenge each correction. `event-envelope` v1 remains byte-identical to the accepted base.

| Check on Node 22.23.2 | Observed result |
| --- | --- |
| `node --test contracts/scripts/validate-contracts.test.mjs` | 64 passed, 0 failed; the existing 51 accepted tests remain registered. |
| `node contracts/scripts/validate-workflow-common.mjs` | Candidate schemas and synthetic facts coherent. |
| `node contracts/scripts/validate-contracts.mjs` | Foundation, identity/project, read API and workflow foundation suites coherent. |
| `npm run lint:openapi --prefix contracts` | Valid, zero errors; one inherited health-route missing-4xx warning. |
| `git diff --check` | Exit 0. |
| `git check-ignore -v .worktrees/` | `.gitignore:18:.worktrees/`. |

These checks establish contract and synthetic-fixture coherence. They do not demonstrate live MySQL locking/atomic audit/outbox, persisted idempotency, assignment or appointment policy, object storage, short-lived download, delivery worker, real notification recipient, API denial, UI behavior, provider integration or legal effect. `settingsVersion`, `grantVersion` and `projectionVersion` are distinct typed fields, not implemented invalidation rules. The event and command wire names remain candidate engineering conventions. No idempotency lifetime, fingerprint algorithm, retention rule, lock order, retry budget or signature method was selected.
