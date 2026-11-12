# Manual NCR response review notification

## Intent

Notify the exact Contractor account that submitted the latest response when the Consultant records a manual NCR decision. Keep the alert inside the existing Site inbox; do not send email or change the NCR, quantity, payment, or penalty rules.

## Source and visibility

- The source is one immutable row in `site_manual_ncr_decisions`, linked to its exact immutable response and manual NCR.
- A `further-instructions` decision produces a `returned` alert; a `closed` decision produces an `approved` alert.
- The recipient is the Customer account recorded on that exact Contractor response. The scoped Site inbox rechecks the awarded Contractor company, exact current Contract/project version, latest response, latest decision for that response, decision/NCR state, and the current Contractor `site.ncr.read` permission for the current NCR state.
- A later response makes the earlier response's decision notice stale and therefore hidden. A later closed state also makes any earlier `returned` notice stale because its source outcome no longer matches the NCR state.
- The notification is inserted in the Consultant decision transaction and deduplicated by exact decision source and recipient.

## Boundaries

- No external delivery, email, new access grant, or permission assignment.
- No change to Consultant decision authority, NCR closure criteria, accepted quantities, payment eligibility, or penalty behavior.
- Existing response-submitted notices remain tied to the exact response and are suppressed after it is reviewed.

## Regression source and verification

The manual NCR lifecycle source in `apps/api/tests/Feature/Site/SiteRfiTest.php` now covers the exact Contractor recipient, returned and approved categories, source-version tampering, and suppression after a newer response. This source has not been executed. Include it in the coordinated API/MySQL, OpenAPI, Web localization, and authenticated Contractor/Consultant bulk verification.
