# Qualified Tender document read — task brief

- **Goal:** let a qualified bidder see the exact issued document-version references for its published Tender package.
- **Owner:** Tender reads package and pinned source facts; Identity and Access supplies current company and scoped role; ControlledEvidence supplies immutable version metadata; Design supplies the frozen drawing membership snapshot.
- **Access:** require a current Contractor company, current Tender-scoped `tender.documents.read` Estimator grant, registered interest, and the latest submitted qualification attempt with a current Pass for the exact package and registration versions. Deny by default and conceal inaccessible Tenders.
- **Data:** return only exact `file_version_id` references from the package pins, with sanitized frozen drawing/revision source selectors. Never return storage locators, checksums, Owner private data, or rival bidder evidence.
- **Delivery:** reading identities does not deliver bytes. A later download endpoint must separately reauthorize the exact file version and company access.
- **Known limits:** addenda are not yet joined to this response. The current issued package has three registered project-document categories plus any frozen drawings; do not require ten entries.
- **Checks:** MySQL feature tests for qualified read, revoked grant concealment, no private fields, exact version pins, and source-unavailable handling; OpenAPI contract lint and phase integration.
- **State:** local only; no push, merge, or deployment. Task remains open pending Owner review.
