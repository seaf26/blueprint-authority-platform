# Verification

## Local contract correction — 2026-10-27

- **Scope:** Tender publication OpenAPI conditionals, a Redocly regression, contracts package test command, and this task record. No runtime or publication behavior changed; accepted PL-01 evidence pins were not edited.
- **Failing-first:** `node --test scripts/lint-openapi.test.mjs` initially failed on four Redocly `no-required-schema-properties-undefined` warnings for `bid_bond_requirement_text` and `bidBond`.
- **Focused contracts:** `cd contracts && /opt/homebrew/Cellar/node@22/22.23.2_1/bin/node --test scripts/lint-openapi.test.mjs scripts/validate-tender.test.mjs scripts/validate-tender-evidence-schema.test.mjs scripts/validate-tender-registration-evidence-upload.test.mjs scripts/validate-site.test.mjs` — 65 passed, 0 failed.
- **Tender validator:** passed (`Tender contract validation passed: proposed schemas and synthetic deterministic facts are coherent.`).
- **OpenAPI lint:** passed for all nine public contract documents. The four Tender conditional-property warnings are gone; one existing Foundation health-endpoint 4xx warning remains.
- **Formatting:** `git diff --check` and scoped trailing-whitespace checks passed.

## Limits

The full aggregate contract inventory still reports the previously recorded accepted Tender/Contracts/Site evidence-pin findings. Those pins were preserved. This correction does not complete Tender workflow stories or Owner acceptance.
