# Tender clarification replay integrity

## Goal

An exact retry of a Contractor question or Consultant answer returns its original command receipt only while the immutable source row, package audit, and transactional outbox event agree.

## Scope

- Tender clarification submission and answer commands only.
- Preserve current actor, appointment, grant, deadline, exact issued-file, clarification status, and response-version rules.
- Preserve the Contractor's original submission receipt after a later Consultant answer changes the question's current status.
- Do not send email or make a pending scope change effective; an Owner-issued addendum remains required.

## Acceptance

- Question replay validates the exact Tender/Project/requester/company/command/file/question source and its matching audit and outbox receipt.
- Question replay returns the original `submitted` receipt at version 1 even if the live question later advances to a response state.
- Answer replay validates the exact clarification, author, disposition, answer, reason, immutable response reference/time, matching audit, and scoped outbox event.
- Event and audit timestamps match the immutable source instant at the precision retained by the database timestamp columns.
- Missing, duplicate, malformed, or mismatched history returns command conflict without adding a response, audit, or event.
- Current identity, appointment, grant, and file authority are still checked before replay.

## Verification status

The deferred API regressions extend `TenderIssuedDocumentsReadTest` for missing submission outbox and altered answer event history. MySQL execution, contract validation, independent review, and bilingual Owner/Contractor acceptance remain pending the coordinated bulk pass. T-03 remains open.
