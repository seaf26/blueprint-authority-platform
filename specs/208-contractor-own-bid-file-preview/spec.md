# Contractor preview of own submitted Tender files

## Task alignment

- **Task slice:** T-04 / W-05: let a Contractor inspect the exact technical file and named-team CVs included in its own received Tender bid.
- **Parent workflow:** qualified Contractor sealed-bid submission.
- **User-visible behavior:** after receipt, the Contractor can open bounded, in-page previews of its submitted technical file and own named-team CVs.
- **Boundary:** no financial envelope bytes, amounts, opening, or evaluator scope are added.

## Authorization and delivery

The existing audited technical-bid and team-CV streams already resolve one exact bid and file. Extend their authorization to allow either the existing assigned evaluation committee or the currently authorized Contractor account whose company owns that exact bid. Contractor access requires current `tender.bid.submit`, the existing issued-document eligibility check, a published exact Tender package, registered company, and a current passing prequalification decision. Cross-company or guessed IDs remain concealed. The exact original/current revision FileVersion tuple is validated before opening the stream; existing private/no-store, exact byte length, and completed-delivery audit rules remain.

The Contractor UI presents only technical and named-team CV previews for its own received bid. It does not render the financial envelope identifier as a file action and does not offer a route to financial bytes.

## Synthetic acceptance source

- API regression source: `apps/api/tests/Feature/Tender/TenderIssuedDocumentsReadTest.php` submits a synthetic technical file and named-team CV as a qualified Contractor, previews those own exact versions, and confirms a different bidder cannot use the same IDs.
- Web regression source: the existing Tender preview/UI regression source pins the Contractor's technical/CV preview links and omission of a financial preview link.
- API source uses synthetic records and authenticated Passport test identities; no password or persisted local account is required.

## Acceptance criteria

1. A qualified Contractor with current Tender bid-submit authority can preview only its own received bid's exact current technical file and own named-team CVs.
2. The existing assigned committee can still preview qualified bidders' technical files and CVs under current evaluation authority.
3. Cross-company, unregistered, unqualified, stale-version, revoked-grant, and guessed-file access is concealed without starting an audit delivery.
4. File bytes remain private, no-store, nosniff, byte-counted, and audited on successful complete delivery.
5. No Contractor or evaluator response contains a financial file stream, financial amount, or opening control.
6. The Contractor page localizes preview labels in English and Arabic and uses the existing bounded PDF/image/text preview behavior.

## Deferred bulk verification

- [ ] Run Tender file-stream authorization and lifecycle API/MySQL regressions serially.
- [ ] Verify OpenAPI/access description and existing route inventory consistency.
- [ ] Run Web lint, typecheck, production build, and preview parser/UI regressions after coding is complete.
- [ ] Walk Contractor and evaluator preview in English and Arabic, including denied/unsupported states.
- [ ] Independently review tenant isolation and sealed-financial paths.

No tests, validators, lint, typecheck, build, or browser walkthrough was run during implementation.
