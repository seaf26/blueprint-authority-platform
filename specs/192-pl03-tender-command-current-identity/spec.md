# PL-03 Tender command current login identity

## Scope

Tender bid mutations must use the current authenticated User-to-CustomerAccount mapping inside their transaction before looking up command receipts or changing bidder state. Require the active account to be the same account and company resolved during preflight, and preserve the Contractor company-type requirement.

## Covered commands

- Register Contractor interest and manage Platform Tender work-field/criteria setup.
- Submit a sealed technical/financial bid (`tender.bid.submit`).
- Revise a submitted sealed bid (`tender.bid.submit` revision path).
- Submit a bidder's response to a committee clarification (`tender.clarification.submit`).
- Publish an Owner addendum, acknowledge an issued addendum, and answer a Contractor clarification.
- Create a committee clarification request.
- Configure or amend evaluation criteria, configure opening readiness, extend the deadline, and record a technical assessment.
- Upload initial technical bid evidence, the encrypted financial envelope, revision technical evidence, named-team CVs, and committee attendance check-in.

## Acceptance

1. Missing or remapped identity during transactional execution returns denied before source or receipt reads, including when the idempotency key already has a committed result.
2. Denial does not add a bid/revision/clarification response, command receipt, audit, or outbox event.
3. No response returns financial-envelope data; sealed financial storage and evaluator containment are unchanged.
4. Existing successful same-identity submissions/revisions/retries retain their current immutable receipt behavior; retry access is reauthorized against current account identity, company, and role before the receipt is read.
5. Add source regressions for identity loss on each command path; execute them in the coordinated API/MySQL bulk pass.

## Verification status

Bid, addendum, clarification, qualification, evaluation configuration, opening readiness, deadline extension, technical assessment, registration, Platform setup, and upload command services now perform the in-transaction current-account check. Identity-loss regression sources cover Contractor registration and Platform work-field create, update, criteria-version create and criteria-version activation in `TenderRegistrationTest` and `TenderSetupAdministrationTest`; package publication including replay; addendum publication and acknowledgement; sealed-bid submission and revision; initial technical evidence (context denial and commit-time object-discard recheck), encrypted financial-envelope, revision technical evidence, and named-team CV uploads; Contractor qualification submission and Owner evaluation; Contractor clarification submission; Consultant clarification answer; Owner committee clarification request; Contractor response to a committee clarification; evaluation configuration and amendment; opening configuration; committee attendance check-in; deadline extension; technical assessment; and prequalification evidence upload. Sealed-bid submission, revision, technical/financial evidence and CV uploads, clarification, and technical assessment cases are in `TenderIssuedDocumentsReadTest`; Contractor submission and Owner evaluation are in `TenderPrequalificationSubmissionTest`; committee request/response are in `TenderBidderClarificationTest`; opening cases are in `TenderOpeningConfigurationTest`; evaluation cases are in `TenderEvaluationConfigurationTest`; addendum publication, acknowledgement and deadline extension are in `TenderAddendumBidRevisionTest`; package publication is in `TenderPackagePublicationTest`; evidence upload is in `TenderPrequalificationEvidenceUploadTest`. The upload regressions remove the mapped login during transactional execution and assert unchanged draft/file version/receipt, audit, outbox, or storage state as applicable. Email ingestion uses a signed provider correlation path and is outside this current-login UI command requirement; its delivery activation remains disabled. Other Tender read and mutation paths still require the final module-wide review and bulk verification. These sources have not been executed. This specification does not close PL-03 or any Tender task.

## Package publication company-remap regression — 2026-11-10

The independent source review found that publication rechecked the current account ID but not its company ID against the preflight snapshot. The transaction now requires both to match before command-receipt lookup. A synthetic MySQL regression remaps the account company during transactional resolution and asserts denial with no package, qualification configuration, command, audit, or outbox writes. Execution remains deferred to the coordinated bulk pass.
