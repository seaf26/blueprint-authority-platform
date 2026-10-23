# Plan — PL-01 scoped notification contracts

1. Preserve all accepted human event schemas/fixtures and introduce a separately
   versioned, closed system envelope.
2. Define a synthetic Communications fixture that references actual Site records.
3. Validate Site first; then derive source-event, recipient, notice, attempt,
   consumer-progress and disclosure results from current source facts.
4. Register focused validation/tests in the cumulative entrypoints and document
   contract proof separately from runtime claims.
