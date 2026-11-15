# T-06/W-05 technical bid list search and filters

## Goal

Help an authorized evaluator find a bid in a long technical-review list without changing the assessment or bidder-selection rules.

## Acceptance

- The existing private technical-review workspace shows a search field for the localized bid number and an assessment-status filter with All, Needs assessment, and Reviewed values.
- Search and status filters combine; the visible count updates in English and Arabic.
- A no-match state explains that the search or status filter can be changed.
- The currently selected visible bid remains selected. If a filter hides it, the first visible bid is shown; no bid is selected when no results match.
- Search/filter controls work with keyboard and touch, have visible labels, and use the existing responsive dashboard controls and RTL layout.
- Filtering is presentation-only. It does not change the authorized API projection, score visibility, assessment payload, private CV/file access, bid status, ranking, or financial-envelope boundary.
- Bid numbering follows the current authorized list order and does not expose company identity or internal bid identifiers.

## Implementation

The technical review client filters only the already-authorized `workspace.bids` projection. `Reviewed` is derived from the existing per-evaluator `weightedScorePercentage` presence. Search compares the localized visible bid label; no company name or raw ID is used. English and Arabic strings are in the dashboard locale dictionary. The existing technical-review progress regression source now includes source assertions for filter behavior and localized labels.

## Deferred verification

Do not run the regression source, lint, typecheck, build, or browser walkthrough during the coding batch. Include all three filter values, search/status combinations, empty results, bid switching with unsaved scores, keyboard operation, mobile layout, and Arabic RTL in the coordinated Tender/Web bulk pass. T-06/W-05 remain open pending bulk verification and Owner review.
