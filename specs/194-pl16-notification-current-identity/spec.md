# PL-16 Site notification user controls current identity

## Scope

Mark-one-read, mark-all-read, and notification-preference mutations must act only for the CustomerAccount currently mapped to the authenticated User at the transactional write boundary.

## Acceptance

1. Re-resolve the active login identity in the transaction and compare exact CustomerAccount/company identity before reading target notifications or mutating read/preference state.
2. Recheck current Contract availability and the existing scoped notification read/site authority before writes.
3. If identity changed, return the existing inaccessible response and create no read or preference changes.
4. Preserve current notification filtering, unread counts, category settings, and role-scoped visibility.
5. Regression coverage denies a preference change after mapping removal; read-one and read-all cases are covered in the bulk authorization pass.

## Verification status

The three write paths now recheck mapping and scope in a transaction. One deferred regression source removes the mapping at each write boundary for preference, mark-one-read, and mark-all-read actions; it is unexecuted. PL-16 stays open pending bulk verification.
