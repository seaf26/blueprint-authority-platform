# Plan: company event notification contracts

1. Add closed internal schemas and a synthetic adapter fixture with historical producer bindings, current routes/recipients/destinations, checkpoints, notices and channel outcomes.
2. Derive producer outputs only through the existing committed-effect helpers; use the existing safe commit simulators where available.
3. Derive current-purpose notices/access projections, reject missing routes, stale/fake provenance, duplicate notices, unsafe retries and leakage.
4. Register the standalone validator without changing OAS/public contracts; run focused, aggregate, compatibility and master checks.
