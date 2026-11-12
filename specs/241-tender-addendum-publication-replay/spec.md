# Tender addendum publication replay integrity

## Goal

An exact Owner retry of an issued addendum returns its original reference only when its immutable addendum, changed-file pins, bidder snapshot, audit, and outbox event still agree.

## Scope and authority

- Applies to `TenderAddendumService::publish` for the current Owner Procurement Manager on the exact published Tender.
- Preserve current package version, scope-change response, addendum number, optional explicit supersession, exact current Project FileVersions, and registered-bidder snapshot behavior.
- Do not add email delivery, alter the issued addendum, or expose financial contents/opening controls.

## Acceptance

- Replay validates the addendum's exact Tender/Project/Owner/actor, command fingerprint, clarification and response version, number, and supersession reference.
- The stored source response must still resolve to the exact clarification and response version; an explicit supersession must resolve to the same predecessor record ID.
- Exact changed FileVersion IDs and their source references match immutable addendum pins; every recipient row has the addendum's exact Tender/Project scope and the resulting snapshot matches the immutable recipient rows.
- Exactly one matching package audit and one matching transactional outbox event bind the same addendum, actor/role, scope, command, result, evidence references, audience snapshot, and issue time. The audit metadata records the publication `command_id`, and replay validates it against the retried command.
- Audit/event/database timestamp comparisons respect the precision preserved by the persisted timestamp columns while requiring the same recorded instant at that precision.
- Missing, duplicated, malformed (including malformed nested JSON event structures), or mismatched history returns retry conflict without creating replacement history. The service examines all outbox rows for the addendum aggregate before accepting the single scoped event.
- The first publication path and its existing access and deadline checks remain authoritative.

## Verification status

- API regression source: `TenderIssuedDocumentsReadTest::test_owner_publishes_next_addendum_from_pending_scope_change_with_exact_current_project_file`, including audit command mismatch, outbox scope/evidence mismatch, and missing event replay conflicts.
- The scenario now asserts that an exact second publication command replays the original addendum ID. Capturing the current Owner company/account in the audit-validation closure fixes the runtime mismatch identified by API static analysis.
- Source implementation and regression are present, including a mismatched nested evidence source reference case; MySQL execution, route/OpenAPI validation, independent review, and Owner browser acceptance remain pending the coordinated bulk pass. T-03 remains open.
