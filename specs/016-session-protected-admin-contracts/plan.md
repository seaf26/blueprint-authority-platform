# Plan: session/protected-administration contracts

1. Add closed schemas and a labelled synthetic fixture for trusted evidence,
   explicit identity bindings, protected decisions, invalidation, and receipts.
2. Implement a pure evaluator which validates the fixture, derives trusted
   authentication and protected-decision facts, then calls accepted read and
   capability evaluators.
3. Add positive and adversarial tests, register only this suite in master
   contract entrypoints, and document execution and limitations.
4. Run focused checks first, then the existing aggregate validators, OpenAPI
   lint/integration, compatibility checks, and one final master test run.
