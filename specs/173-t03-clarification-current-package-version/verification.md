# T-03 verification checkpoint — Tender package/addendum acknowledgement

## Reconciliation result

The approved T-03 clarification boundary is already supported in the actual
Tender runtime. No production behavior, public contract, email dispatch, or
authority rule was changed in this checkpoint.

- The Contractor acknowledgement route accepts only the current Tender package
  record/business versions and the exact addendum business version. The service
  re-reads the qualified issued-documents context, scopes the action to a
  Contractor Estimator and its registered company, and rejects stale or closed
  requests.
- Acknowledgements preserve the tender, company, actor, package business
  version, addendum version, command identity, immutable audit reference, and
  outbox record. Replay with the same actor and fingerprint returns the prior
  record without a second acknowledgement.
- Contractor clarification reads are company-scoped; the existing feature
  coverage keeps other bidders' clarification records and requester identity
  concealed. A `scope_change_pending` clarification cannot become shared
  Tender scope until the Owner Procurement Manager publishes a numbered
  addendum from its current unissued document versions.
- The authenticated Contractor UI already renders acknowledgement and pending
  scope-change status through the shared English/Arabic locale copy. It sends
  the package record/business versions and selected addendum version through
  the CSRF-protected same-origin BFF route. It sends no email.

## Added regression proof

`TenderIssuedDocumentsReadTest::test_qualified_estimator_acknowledges_one_exact_addendum_version_idempotently`
now asserts the persisted Contractor company and actor, exact package and
addendum business versions, command identity, and immutable acknowledgement
audit reference after an accepted command and idempotent replay.

`TenderAddendumBidRevisionTest::test_each_recipient_company_needs_its_own_exact_addendum_acknowledgement`
adds deferred coverage for two registered recipient companies: the first
company's exact acknowledgement satisfies only its own snapshot, while the
second company's stale addendum-version acknowledgement leaves its addendum
unacknowledged. Existing stale-package-version and pending-scope-change tests
continue to cover the other requested boundaries; the Owner addendum workspace
regression explicitly keeps a pending scope-change response separate from its
published-addenda list until publication.

## Deferred acceptance

No executable checks were run in this batch by instruction. T-03 remains open
for the bulk API/web suite, OpenAPI/route-parity checks, and an authenticated
English/Arabic Contractor walkthrough that exercises a non-default package
record version, stale rejection, and replay. Owner review must confirm that no
additional addendum supersession or notification policy is intended.
