# Tender evidence metadata foundation

Persist the submitter's evidence category and declared expiration date alongside an immutable controlled FileVersion. This allows later Tender qualification attempts to resolve exact evidence IDs and inspect category/expiry facts without trusting a filename. Classification and expiration remain optional at the generic evidence layer because Design uploads do not use Tender evidence categories. No accepted MIME formats or expiration-required policy is introduced here.

This is groundwork for T-02 / BA-T04. It does not implement a Tender upload endpoint, prequalification submission, evaluation, bidder download permissions, or dashboard flow.
