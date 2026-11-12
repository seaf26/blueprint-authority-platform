# Tender Owner company type compatibility

## Goal

Allow current `Owner` companies to use Owner-scoped Tender workflows that were still restricted to the legacy `Client` company type. Preserve `Client` compatibility during the transition.

## Scope

The shared `OwnerTenderCompanyType` predicate accepts `Owner` and legacy `Client`. It is applied only after resolving the authenticated company, and every workflow continues to check the exact Owner company, current scoped permission, accepted role, Tender state, and transactional identity where applicable.

Affected reads and commands:

- Tender status and addendum workspace reads.
- Prequalification evaluation.
- Addendum publication and bid-deadline extension.
- Owner committee clarification request creation; Consultant access remains separately supported.

Owner Tender opening and evaluation queues already accept both `Owner` and `Client` and are not behaviorally changed by this slice.

## Synthetic regression coverage

- `TenderStatusReadTest` changes the synthetic Owner company type to `Owner` and expects the scoped Owner projection.
- `TenderAddendumBidRevisionTest` exercises deadline extension, addendum workspace read, and addendum publication as an `Owner` company.
- `TenderPrequalificationSubmissionTest` evaluates a synthetic submitted attempt after changing its Owner company type to `Owner`.
- `TenderBidderClarificationTest` uses an `Owner` company for the committee request lifecycle.

## Boundaries

No grant, role, API shape, published Tender rule, email delivery, bid opening, price visibility, award, LOA, or payment behavior is added. Existing scoped permissions remain the authorization source.

## Verification status

Regression sources are present but unrun. Include the affected serial MySQL Tender lifecycle and authorization tests, route/OpenAPI parity, and Owner/Consultant bilingual workflow walkthrough in the coordinated bulk verification. Keep T-01/T-02/T-03/T-07 open until their full acceptance criteria, review, and owner review pass.
