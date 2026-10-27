# Tender publication schema lint correction

## Task

Correct the Tender OpenAPI publication schema's conditional bid-bond constraints so that they remain equivalent to the accepted Tender JSON schema and the implemented command contract, while eliminating the four undefined-property lint warnings.

## Authority and boundaries

- OpenAPI owner: `contracts/openapi/phases/tender.yaml`.
- Comparison source: `contracts/schemas/tender-contracts.schema.json` and `PublishTenderPackageController`.
- No runtime, Tender business-rule, accepted evidence-pin, package, or publication behavior changes.
- Do not rewrite accepted PL-01 evidence pins to suppress aggregate findings.

## Acceptance checks

- Add a regression that fails while Redocly reports either conditional field as undefined.
- Keep the requirement text and bid-bond evidence category required only when `bid_bond_required` is true; forbid both when false.
- Run Tender contract tests/validator, OpenAPI lint, and whitespace checks.
