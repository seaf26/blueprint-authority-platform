# Site inspection correction history

## Task brief

- **Task ID:** SITE-IR-HISTORY-CHAIN-01
- **Goal:** Show the authorized Contractor and Consultant the exact linked history from an inspection through its Grade C correction follow-up and any subsequent grading.
- **Owned files:** Site scoped inspection read service/repository as needed, `contracts/openapi/phases/site.yaml`, dashboard allowlist/types, inspection detail page and locale dictionaries, focused Site API/dashboard tests, this plan and `specs/008-site-contracts/{tasks,verification}.md`.
- **Required contracts:** Site inspection request, Grade C decision/follow-up linkage, current scoped inspection read, FileVersion evidence access, existing Site permission IDs and EN/AR dashboard localization rules.
- **Rules:** Read-only projection; derive every link from server-verified record relationships and the current authorized request. Preserve exact immutable refs and business versions. Do not broaden access, change grade/appeal/quantity rules, or expose storage metadata. Missing or inconsistent linked records fail closed.
- **Checks:** Focused MySQL inspection feature tests for authorized chain visibility and foreign/revoked access; dashboard projection and route tests; Site OpenAPI/fixture validation; PHP Pint/PHPStan; web Biome, typecheck and production build; `git diff --check`.
- **Base revision:** `88e97dedfd47c690b7c8ae530af19cd8b587fc32`.
- **Next dependency:** Seaf reviews the exact verified result; broader Site acceptance remains open.

## Execution

- [x] Add failing tests for original-to-follow-up and follow-up-to-predecessor history, current business versions, and denied access.
- [x] Add the smallest scoped projection and bilingual history display.
- [x] Verify focused checks; record results in `specs/008-site-contracts/verification.md`.
- [x] Independent reviewer checked authorization, source linkage, outcome completeness, and UI evidence references; two findings were fixed with regressions.

## Verification and status

- API focused tests: 3 tests / 42 assertions passed.
- Web dashboard data tests: 121 passed; Site dashboard route tests: 20 passed.
- Site fixture tests: 40 passed; OpenAPI lint passed for all 9 documents with existing unrelated warnings.
- Pint, PHPStan (0 errors), Biome, typecheck, production build, and `git diff --check` passed.
- Independent review passed against base `88e97dedfd47c690b7c8ae530af19cd8b587fc32`.
- No task/story is marked Done; Seaf's review of the exact verified result remains required.
