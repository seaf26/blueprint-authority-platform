# Tender alternative decision notice

## Intent

Give the registered Contractor representative a persistent in-app notice after
the configured Tender authority records the final technical admissibility
decision for a separately submitted alternative.

## Behavior

- Create the notice in the same transaction as the immutable final decision and
  its committed workflow event.
- Resolve the recipient from the exact registered bid's current representative.
- Recheck the active Contractor account, registration, qualification, current
  published package and bid version, latest evaluation configuration, decision
  event, the exact configured committee decision authority and its current
  grant, and the Contractor's exact Tender-scoped submission grant whenever
  the inbox item is listed or opened.
- Hide a notice if its package, bid, configuration, registration, or authority
  no longer matches the committed decision.
- Expose only a fixed notice code, occurrence timestamp, and exact documents
  workspace target. Do not put the decision reason, evidence, competitor data,
  financial data, or alternative identifiers in the notice projection.
- Render the notice in English and Arabic through the existing Project
  Notifications panel on the Contractor Tender status page. Opening the notice
  navigates to the Tender documents workspace.
- Do not send email or alter sealed financial data, recommendation, award, LOA,
  or Contracts activation behavior.

## Acceptance

1. A final admissible or not-admissible decision creates one notice for the
   currently registered representative in the same transaction.
2. A different company, former representative, unqualified bidder, revoked
   bidder or decision-authority grant, a decision maker who no longer matches
   the configured committee authority, changed bid/package version, or
   superseded committee configuration cannot read the notice.
3. The notice is generic and excludes the decision reason and all bid or
   financial contents.
4. The web inbox accepts only the fixed Tender documents destination and shows
   localized copy in English and Arabic.
5. Email and external delivery remain inactive.

## Verification boundary

Regression sources are included during coding. Execute them in the coordinated
post-coding API/MySQL, OpenAPI/route, Web, and authenticated EN/AR bulk pass.
Keep PL-16, T-06, and W-05 open until that pass and Owner review.
