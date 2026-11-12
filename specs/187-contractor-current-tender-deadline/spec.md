# Contractor current Tender deadline

## Task brief

- **Status:** implementation slice in progress; regression sources are deferred to the project bulk pass.
- **Task:** T-04/T-07 — show the authoritative current bid deadline to the Contractor.
- **Starting revision:** `5470a1d` on `feature/blueprint-completion`; the checkout contains extensive pre-existing dirty work, which must remain intact.
- **Owned files:** `ReadTenderStatus`, Tender status API regression, Tender OpenAPI/schema/fixture, web status parser/type/page/regressions, and the full-completion plan.
- **Dependency:** use the effective bid deadline already resolved from immutable `tender_bid_deadline_versions`; no new database field or deadline policy is introduced.

## Problem

Owner Tender status displays the current bid deadline and version after an extension. Contractor status exposed the version but omitted the date. The Contractor status page therefore could not tell a bidder which cutoff the server would enforce.

## Acceptance

1. A currently authorized Contractor Estimator receives the current effective bid deadline in its own Tender status response. The value matches the latest append-only deadline version, falling back to the published package deadline when no extension exists.
2. The response continues to contain only that Contractor's registration, qualification, acknowledgements, bid state, and clarification identifiers. It does not include Owner counts, pending items, financial amounts, or envelope/file secrets.
3. The web boundary validates an exact typed response and presents the deadline using the selected project timezone and English/Arabic locale.
4. API, OpenAPI, JSON companion schema, and synthetic Tender fixture agree on the response field.

## Scope

Presentation of a deadline already used by bid upload/submission/revision. No extension command behavior, email, opening, price view, ranking, award, LOA, or production action changes.

## Deferred verification

Add focused API, web parser, Tender contract/fixture, and authenticated bilingual status-page regression checks to the coordinated bulk verification. No tests, validators, builds, or browser walkthroughs were run for this implementation slice.
