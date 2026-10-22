# Plan

1. Add closed Tender aggregate/read/command/result/transition and v2-specialised event schemas using shared vocabulary.
2. Add a closed synthetic fixture schema and deterministic evaluator with supplied authority/state/version facts.
3. Exercise accepted and denied Tender cases, including idempotency, privacy, scope, versions, duty denial, and event binding.
4. Define standalone proposed OpenAPI 3.1 read/command endpoints; lint and bundle it without registering it in the aggregate API.
5. Record checks, mapping, and handoff requirements for serial integration.

Source business versions are fixture facts. Wire names below are proposed engineering names, not new approved business decisions.
