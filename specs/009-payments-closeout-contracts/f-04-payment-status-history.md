# F-04 payment-status history checkpoint

## Confirmed safe slice

The read-only F-04 checkpoint exposes existing immutable Owner instructions for one current-authorised Contract. Every returned item is pinned to its Owner instruction, IPC version, QS decision, and RE certification business versions. Historical instructions remain visible after later Contract-version changes, but every join remains restricted to the same Contract ID and Project ID.

The result is limited to `OwnerApproved`, `Unpaid`, and `Unavailable`. It displays the existing missing-source explanation for contract payment terms, rate, deduction, due-date, bank-evidence, and transfer sources. English and Arabic dashboard states cover loading, inaccessible, unavailable, and empty histories.

## Explicit exclusions

This checkpoint creates no money amount, formula, deduction, due date, transfer, provider call, bank verification, payment-state transition, audit event, outbox message, migration, or write. The existing Owner instruction producer and its immutable migration remain F-03-owned adjacent work, not part of this reader.

## Verification state

Focused contract and web regression sources were added. By instruction, no test, lint, migration, database, or shared verification command has run while the local test database is partially migrated. F-04 remains open.
