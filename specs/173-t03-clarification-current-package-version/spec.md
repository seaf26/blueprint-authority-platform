# T-03 — current package version for Contractor clarification submission

- **Task:** T-03 — preserve the existing scoped clarification command's optimistic-concurrency contract in the Contractor workspace.
- **Status:** implementation checkpoint only. T-03 remains open pending the bulk verification pass and Owner review.
- **Current revision:** existing dirty worktree; no unrelated tracked or untracked change is modified.

## Authority and scope boundary

- `contracts/openapi/phases/tender.yaml` defines `submitTenderClarification`, whose command carries `expected_concurrency_version` and `business_version` for an exact published Tender package.
- `TenderClarificationService::ask()` compares both supplied values to the current Tender package before recording the clarification.
- `ReadIssuedTenderDocuments` already returns `package_record_version` and `package_business_version`; `dashboard-data.mjs` validates and maps both values to `IssuedTenderDocumentPackage`.
- This is a presentation request-binding correction only. It changes no API schema, policy, database, seed, file access, addendum, financial-envelope, opening, price, ranking, approval, signature, email, award, or LOA behavior.

## Exact acceptance

1. The Contractor clarification form submits `expected_concurrency_version` from the current issued-documents package projection, not a literal value.
2. It continues to submit the current package business version, exact selected issued FileVersion, question text, CSRF token, same-origin request, and idempotency key through the existing route.
3. If the package version is stale by the time the command reaches the API, the existing API conflict behavior remains authoritative; the UI does not retry, fabricate, or bypass it.
4. A source regression protects the binding to `packageData.packageRecordVersion` and rejects a hard-coded record version.
5. English and Arabic behavior remains unchanged because this uses existing data and does not introduce new user-facing copy.

## Current behavior and demonstrated gap

`TenderDocumentActions` receives `packageData.packageRecordVersion`, which is supplied by the authenticated issued-documents read model, but the clarification POST body used `expected_concurrency_version: 1`. The API service checks that value against `tender_packages.record_version`.

Consequently, a Contractor viewing an issued package whose current record version is not one can submit a request the API must reject as stale, despite the correct version already being available in the same page model. This is an existing data-binding inconsistency, not a new clarification lifecycle rule.

## Dependencies, fixtures, preview roles, and owned files

- Existing runtime dependencies: `TenderClarificationService`, `ReadIssuedTenderDocuments`, `dashboard-data.mjs`, and the same-origin `/api/tenders/{tenderId}/clarifications` BFF route.
- Existing synthetic fixture: `apps/web/scripts/dashboard-data.test.mjs` already maps an issued-document package with `package_record_version: 2`. The source regression reads the Contractor action component only; it creates no account or record.
- Existing browser preview roles are unchanged: an authorized Contractor Estimator uses the normal existing preview login and Tender registration/grant. No credentials or new preview seed are recorded here.
- Owned files: this spec, `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/documents/tender-document-actions.tsx`, and `apps/web/scripts/tender-clarification-route.test.mjs`.

## Deferred bulk verification

No executable checks are run in this coding batch. Defer:

- focused web source regression and dashboard-data adapter tests;
- Tender clarification API lifecycle/authorization tests, contract/OpenAPI validation, and route parity;
- web lint, typecheck, production build, and authenticated English/Arabic Contractor walkthrough, including a synthetic package record version greater than one;
- full API/web bulk verification and exact Owner review.

## T-03 acknowledgement and addendum reconciliation checkpoint

The current runtime already satisfies the approved acknowledgement boundary:
the Contractor BFF binds the current issued package record/business versions
and selected addendum version, while the API re-checks qualification, company
scope, Tender state, deadline, idempotency, and every supplied version. Its
immutable acknowledgement history preserves the acting account, company,
package business version, addendum version, command identity, audit reference,
and outbox event.

Bidder-specific clarification records remain private to the requester company
and appointed Project Director. A response marked `scope_change_pending` is
not shared Tender scope: only an Owner Procurement Manager may publish a
numbered addendum, from current unissued document versions. The existing
English/Arabic Contractor presentation already states both boundaries and
does not send email.

The only missing focused proof was persistence of the exact acknowledgement
history after idempotent replay. The existing acknowledgement feature test now
asserts that history and audit binding; see `verification.md`. No runtime or
contract change is warranted.

The follow-up source regression also proves acknowledgement matching is scoped
to each registered recipient company: one company's exact acknowledgement
does not satisfy another company's addendum snapshot, and the second company's
stale addendum version remains unacknowledged. No runtime or contract change is
warranted.

## Unresolved decisions and completion gate

Clarification delivery/email, addendum supersession policy, official financial opening, price comparison, scoring/ranking, approval, signature, award/LOA, provider activation, and deployment remain outside this slice. Do not infer an addendum supersession relationship; `specs/160-tender-owner-addendum-supersession` remains decision-gated. T-03 stays open until deferred verification succeeds and the Owner reviews the exact result.
