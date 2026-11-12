# Project creation tasks

- [x] Define the minimal draft-only create request and unset regional defaults.
- [x] Add company-scoped API command, idempotency receipt, immutable audit, and transactional outbox.
- [x] Allow optional locale/timezone/currency to be chosen during project creation; retain null for unset values and include them in idempotency and created-event payloads.
- [x] Add authenticated BFF, CSRF/origin-checked route, and bilingual project creation screen.
- [x] Align OpenAPI, schema, route inventory, and synthetic request/response/event fixture.
- [x] Add API and web regression sources.
- [ ] Run API/MySQL authorization, lifecycle, idempotency and atomicity checks in the coordinated bulk pass.
- [ ] Run contract and route-inventory validation plus web lint/typecheck/build.
- [ ] Walk Owner creation in English and Arabic; verify denied and unavailable states and confirm no implicit project read grant.
- [ ] Complete independent review and owner review before closing task 079.
