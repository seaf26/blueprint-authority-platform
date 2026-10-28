# Plan

1. Add focused MySQL command tests for allowed bootstrap, invalid targets,
   matching retries, changed retries, existing authority, audit and outbox.
2. Add only the singleton state/receipt and audit persistence needed to lock the
   one-time effect; do not alter accepted evidence pins.
3. Implement a transactional IdentityAccess service and registered console
   command with strict inputs and no user-provided authority tuple.
4. Run focused MySQL, static, Tender contract, and diff checks; record any
   aggregate evidence-pin failures separately.
