# Plan — PL-01 scoped notification contracts

1. Preserve all accepted human event schemas/fixtures and introduce a separately
   versioned, closed system envelope.
2. Define a synthetic Communications fixture that references actual Site records.
3. Validate producer Site facts first, then derive source event and recipient-free
   intents. Check named notices against the supplied route and current scoped Site
   facts separately from their producer snapshot.
4. Check channel/attempt identity, per-consumer progress, recoverable rejected
   envelopes and operation-specific private projections.
5. Register focused validation/tests in the cumulative entrypoints and document
   contract proof separately from runtime claims.
