# Verification

## Local contract correction — 2026-10-27

- **Scope:** `contracts/openapi/phases/site.yaml`, its aggregate `contracts/openapi/v1.yaml` reference, and a Site contract regression. No API route or runtime behavior changed.
- **Regression:** added a check requiring one OpenAPI path template for both HTTP methods. The POST operation defines `evidenceId` as a target Site business-record ID; GET defines the same path parameter as an exact contract-scoped FileVersion ID. The regression also rejects the previous second path whose only difference was its path-parameter name.
- **Focused test:** `cd contracts && /opt/homebrew/Cellar/node@22/22.23.2_1/bin/node --test scripts/validate-site.test.mjs` — 33 passed, 0 failed.
- **Site validator:** `cd contracts && /opt/homebrew/Cellar/node@22/22.23.2_1/bin/node scripts/validate-site.mjs` — passed.
- **Aggregate OpenAPI lint:** `cd contracts && /opt/homebrew/Cellar/node@22/22.23.2_1/bin/node scripts/lint-openapi.mjs` — valid, with five existing warnings (Foundation health operation lacks a 4xx response and four Tender schema conditional-property warnings). No unresolved references were reported.
- **Format:** `git diff --check` and scoped trailing-whitespace check for the Site contract/test/spec files — passed.

## Limits

The correction documents existing routes only. It does not add a Site API or prove upload/download authorization, evidence ownership, or workflow acceptance. Related stories and gates remain open for end review.
