# PL-03 Contract upload current login identity

## Scope

Contract Site handover attachment uploads and Contract programme source uploads must validate the authenticated User's current CustomerAccount mapping in every transaction that prepares, authorizes, or commits a scoped file upload. A previously captured account ID is insufficient if the User has been unlinked or remapped.

## Acceptance

1. The transactional context and upload `stillAuthorized` callback resolve the current account from the authenticated User and require the same account and company as preflight.
2. On identity loss or remapping, the upload is denied and does not create a FileVersion, handover attachment/programme source reference, command receipt, audit, or outbox effect.
3. Existing exact contract, handover revision, accepted-LOA, role, and evidence-scope checks remain in force.
4. Add regression source for identity loss during both upload families and exercise it in the bulk API/MySQL verification.

## Verification status

The current-user mapping checks are implemented in both upload workflows and callbacks. Regression sources cover identity loss during handover replay and programme context resolution, plus identity loss at the transactional file-commit recheck after staging for both upload families. The commit-recheck cases assert unchanged FileVersion, upload receipt, attachment/programme source, audit, outbox, and private object storage state. None has been executed. PL-03 and the relevant Contract tasks stay open pending bulk verification.
