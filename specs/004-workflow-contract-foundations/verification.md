# Workflow contract foundations verification

## Interface for phase owners

- Schema IDs: `https://blueprint-authority.local/contracts/workflow-common/v1`, `https://blueprint-authority.local/contracts/event-envelope/v2`, and `https://blueprint-authority.local/contracts/workflow-fixture/v1`.
- Standalone check: `node contracts/scripts/validate-workflow-common.mjs`.
- Master check: `node contracts/scripts/validate-contracts.mjs`; master tests import `validate-workflow-common.test.mjs` explicitly.
- A phase event must select one closed v2 payload alternative; an untyped/open payload is invalid. Phase owners can add a new closed payload alternative and matching source-linked fixture case without changing the legacy v1 event contract.

## Model boundary

The checks validate JSON shapes and derive fixture outcomes from synthetic facts. They are not transaction commits, retry storage, locking, storage-object validation, current-access policy, worker delivery, notification rendering, or production evidence.

## Required verification before handoff

Run with Node 22:

1. `node --test contracts/scripts/validate-contracts.test.mjs`
2. `node contracts/scripts/validate-contracts.mjs`
3. `npm run lint:openapi --prefix contracts`
4. `git diff --check`

Record exact command outputs, test count, branch/base relationship, and remaining gaps after a fresh verification worker reviews the implementation.
