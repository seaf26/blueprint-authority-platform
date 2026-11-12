# PL-03 Payment dispute retry identity

## Goal

Do not return a persisted IPC quantity-dispute command receipt from the database-exception recovery path after the authenticated user's current Customer Account mapping has disappeared.

## Scope

- A query exception may occur after a concurrent request has committed the same command receipt.
- Recovery must never expose the prior result without current identity and the normal action authorization path.
- If the login mapping is no longer active, return the ordinary denied response and do not read or expose receipt contents.
- If identity remains active, report a conflict for the uncertain transaction. The caller may retry; the normal command flow then rechecks current authority before replaying the immutable receipt.
- Preserve existing command, dispute, audit, and outbox records.

## Acceptance

1. A synthetic query exception with an existing command receipt and a missing current login mapping returns 403 without exposing receipt data.
2. No dispute, audit, or outbox row is created by the failed attempt.
3. Active-identity retries continue through the ordinary transaction path, where current scope, role, appointment, and capability checks precede receipt replay.
4. No permission or dispute policy is added or broadened.

## Verification

`CertifyIpcQuantityTest::test_quantity_dispute_query_exception_does_not_replay_a_receipt_after_login_identity_is_lost` is added as synthetic regression coverage. It was not executed during the coding batch; include it in the isolated MySQL bulk verification.
