# Project creation implementation evidence

## Implemented source

- `POST /api/v1/projects` accepts only a trimmed project label and an `Idempotency-Key`. The authenticated account and company are resolved server-side; current company-scoped `project.create` authority for Owner CEO or Owner Project Manager is checked within the transaction.
- A new project is a non-operational `draft`, with record/business/settings versions set to 1. Locale, timezone, and currency may be supplied explicitly in the create request; omitted or null values stay null and source references remain empty. No project access grant or dependent workflow record is created.
- Project, idempotency receipt, immutable creation audit, and `project.created` outbox event are written in one transaction. Per-account locking serializes command retries; the key is stored as a hash and exact same-input retries replay the original result, while changed input conflicts.
- The Next.js BFF binds the current session and strictly validates the API result. Its same-origin route checks CSRF and accepts only the label and idempotency header. The bilingual project list links to the creation form; the form reports the draft result without implying that project read access was granted.
- OpenAPI, the project settings schema, route inventory, and synthetic fixture were updated together.

## Regression sources added; execution deferred

- `apps/api/tests/Feature/Projects/ProjectCreationTest.php` covers successful creation with unset and configured settings, settings recorded in immutable audit/outbox, atomic audit/outbox/receipt counts, exact retry replay, changed-settings conflict, invalid locale/timezone/currency, wrong authority, unexpected caller scope, and absence of implicit grants.
- `apps/web/scripts/project-create.test.mjs` covers session-bound settings serialization, strict response parsing, invalid input, protected route checks, and bilingual optional-settings UI wiring.

No test, migration, contract validator, lint, typecheck, build, or browser command was run for this implementation checkpoint. Task 079 remains open until those checks, independent review, and the bilingual browser walkthrough pass.
