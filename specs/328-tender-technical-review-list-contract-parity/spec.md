# T-06 / W-05 technical-review list contract parity

## Scope

Decode the current-account technical-review Tender list according to its actual API projection. The technical-review endpoint intentionally omits `project_id`; the prequalification evaluator endpoint continues to require it for project locale and timezone lookup.

## Behavior

- The technical-review list accepts rows containing Tender ID, package number, package business version, and initial deadline, without requiring or synthesizing `project_id`.
- If `project_id` is present, it must remain a valid UUID; malformed optional scope data makes the response unavailable.
- The prequalification evaluator list continues requiring a valid `project_id`.
- No API projection, permission, bidder/bid visibility, or financial envelope behavior changes.
- The existing sidebar destination remains the current Technical Bid Review workspace.

## Regression source

`apps/web/scripts/dashboard-data.test.mjs` covers a valid technical-review row without `project_id`. The existing evaluator-list source continues asserting a required project scope. Execute both in the coordinated Tender/Web bulk pass; T-06 and W-05 remain open until full verification and review.
