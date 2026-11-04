# Site acceptance gap implementation

## Goal

Close demonstrated gaps from the Site acceptance audit while preserving current authority boundaries. Use synthetic records only. Keep all tracker tasks open until the full criteria and owner review are complete.

## Global constraints

- Do not alter `tmp/` or accepted PL-01 evidence pins.
- Preserve the existing rule that Grade A/B accepted quantity is capped by the signed contract work-item total; partial IPC claims remain supported.
- NCR closure alone must not affect payment eligibility.
- Keep financial opening, email delivery, signing, and production actions disabled.
- Reuse current Site APIs and contracts where possible; update OpenAPI/schema/fixtures only if the public shape changes.
- Add regression coverage before implementation, run focused tests serially against the configured disposable MySQL database, and report unrelated PHPStan baseline failures separately.
- Update the existing Site verification record and Notion evidence, but do not mark E-02, E-04, or E-05 Done.

## Task 1 — Strengthen E-02 and E-04 lifecycle regression evidence

Add focused API regression assertions for the already implemented Grade A/B and manual NCR paths. Prove Grade A's existing null-reason semantics and Grade B's exact persisted condition reason, business version, and accepted-quantity version; reject mutation of the decision and accepted quantity; and prove cumulative claims cannot consume more than the accepted source quantity. Preserve partial claims and Grade B condition behavior. For manual NCRs, prove the requested deadline is persisted and returned as `deadlineAt`, and cover a Contractor response after that deadline. Do not change lifecycle rules unless an assertion exposes a concrete defect.

Owned files: the existing Grade A/B and NCR API feature tests, plus the Site verification record if needed. No public API shape change is expected.

## Task 2 — Require a linked inspection when an RFI answer flags changed completed work

Make the Consultant explicitly indicate when an issued RFI answer affects completed work and requires a new inspection request. Persist this choice on the immutable answer version and expose it in the scoped answer/history projection. For an answer flagged as requiring reinspection, the Contractor's follow-up inspection request must reference that exact issued answer version; preserve the existing optional RFI reference behavior for unrelated inspections. Show the required follow-up clearly in the Contractor Site UI in English and Arabic, with an exact answer link and a “required” state until a linked inspection request exists, then a “request submitted” state. Do not imply the inspection itself is complete, and do not change Grade, payment, or handover authority.

Owned files: current RFI answer service/repository/controller/request/response, relevant migration, Site OpenAPI/schema/fixture only if required, current inspection submission validation, the corresponding Site UI/BFF/localization, focused tests, and the existing `specs/071-site-rfis/tasks.md` or verification record for the acceptance checkpoint. Follow existing versioning, authorization, and idempotency patterns.

## Verification

- Focused serial PHPUnit lifecycle tests for Tasks 1 and 2.
- Changed-file Pint, PHP syntax, and focused PHPStan where available.
- Relevant Site OpenAPI, fixture, route-coverage, and phase validators if contracts change.
- Focused web tests, typecheck, and production build for Task 2.
- `git diff --check` and a fresh independent review after each task.
- Record exact commands and results in the plan ledger and Site verification record. No task status changes without complete acceptance and owner review.
