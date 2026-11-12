# Tender technical review — progressive criteria navigation

## Goal

Make the technical assessment screen easier to scan when a bid has several criteria. Keep one criterion expanded at a time, show how much of the assessment is complete, and provide direct previous/next navigation. Preserve the assessor's private draft values and the existing immutable assessment command.

## User behavior

- Selecting a bid opens its first criterion that still needs a valid score or required evidence; a fully complete bid opens its first criterion.
- The reviewer can navigate criteria with localized Previous/Next buttons or select a criterion directly from an accessible navigator.
- The reviewer can jump to the next incomplete criterion in configured order; the shortcut wraps to earlier criteria and disables when no other incomplete criterion exists.
- The navigator shows each criterion's weight and completion state; on mobile it scrolls horizontally, and on larger screens it sits beside the active assessment.
- The page provides a localized empty state when no technical criteria are configured.
- The assessment cannot be submitted when the Tender has no configured criteria.
- Only the selected criterion's score, evidence, and rationale controls are shown at once.
- Submitted technical files and proposed team/CV preview controls are grouped in a collapsed-by-default native disclosure above scoring. Its bilingual summary reports the file and team-member counts; keyboard activation expands or collapses the group without changing preview authorization or fetch behavior.
- The page shows a localized completed-criteria count and current criterion position.
- Switching bids retains each bid's draft scores and selects that bid's next incomplete criterion.
- Invalid or incomplete criteria remain visibly marked as needing input. The Save assessment command still validates every criterion and uses the existing API payload and permission scope.
- The active criterion lists the specific issue in English and Arabic: a missing score, a score outside the configured range, and/or missing criterion-required evidence. The status reflects the same completion rules used by the navigator and omits resolved issues as the draft changes.
- Configured score bounds and fractional criterion weights use the active locale's digits without rounding away their configured precision.
- English and Arabic copy, direction, keyboard-operable criterion buttons, and the optional rationale disclosure remain supported.
- While the authenticated review workspace is loading, show a localized account-locale status card with the correct document language and direction. It must not expose bid, contractor, file, or financial details. The loaded review page continues to apply project locale after resolving authorized Tender context.

## Non-goals and invariants

- No permission, scoring, ranking, financial opening, recommendation, award, or notification changes. The existing authorized review read may include its scoped project ID as locale/timezone presentation context; it must not expand access or expose financial fields.
- Do not persist drafts or automatically submit scores.
- Do not change how evidence is selected, how weighted scores are calculated, or how assessment versions are recorded.

## Owned files

- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/technical-review-workspace.tsx`
- `apps/web/src/app/(main)/dashboard/tenders/[tenderId]/evaluation/technical/loading.tsx`
- `apps/web/src/lib/i18n/dashboard-locale.ts`
- `apps/web/scripts/tender-technical-review-progress.test.mjs`
- `apps/web/package.json`

## Deferred verification

Per the coding-first instruction, do not execute tests or static checks in this implementation batch. During the bulk verification pass, run the new source regression, web lint/typecheck/build, and authenticated English/Arabic browser walkthroughs. Confirm criterion progress with valid and invalid score/evidence combinations, switching among bids, keyboard navigation, and unchanged API assessment payload. Keep the parent Tender/UI tasks open until all required bulk checks and review pass.

## Source review checkpoint

- Independent source review found and prompted fixes for first-incomplete-criterion initialization, valid score/range checks in completion state, locale-formatted progress numbers, and Save-time score-range validation.
- A later UI pass replaced the vertically stacked criterion disclosures with a responsive navigator and one active criterion panel. The deferred source regression now covers its accessible current-step state, bilingual copy, and empty-criteria state. Independent source review found stale variable-name assertions; those were corrected and independently re-read. No test was run.
- The Save command still uses the same endpoint, permission scope, version fields, evidence references, and score payload structure.
- Evidence selection remains visible and required when configured by the criterion. Optional supporting evidence is progressively disclosed and does not add a default-visible input.
- A fresh source review is pending after the latest fix. No tests or static checks were run.
- **Localization/privacy continuation (2026-11-10):** all weighted-score displays now use locale-aware decimal digits and percent signs for English and Arabic, including saved-score badges and the assessment result message. The evaluator no longer sees truncated company UUIDs in bid cards or the selected-bid heading; the existing numbered bid label remains. Bid selection copy now describes choosing a bid in both locales. The assessment payload and evaluation access are unchanged. Deferred regression assertions cover localized formatting and the absence of company-ID fragments. No test or browser check was run.
- **Configured-label continuation (2026-11-10):** tender evaluation criteria now accept an optional Arabic label, preserve it as immutable configuration data, and return it in technical-review projections. Arabic review uses that label when present, then falls back to existing built-in translations or the primary label. Existing criteria without Arabic labels remain valid; scoring, permissions, and the assessment payload are unchanged. Added regression sources for storage/projection and strict BFF parsing. No tests, migration, or validator was run.
- **Submission-materials progressive disclosure (2026-11-10):** grouped the technical-submission preview and proposed team/CV previews in a collapsed-by-default native `<details>` disclosure above the active criterion. English and Arabic summaries show the number of files and team members; a visible chevron reflects the open state and respects reduced-motion settings. Private preview endpoints, access checks, file buffering, scoring, and assessment commands are unchanged. Extended the deferred UI source regression. No tests, lint, typecheck, build, or browser review was run.
- **Optional-evidence progressive disclosure (2026-11-11):** the current criterion keeps required evidence visible and marked required; optional evidence is behind a keyboard-operable native disclosure. A localized summary indicates when optional evidence has been selected. Scoring, evidence references, and API payloads are unchanged. Regression source was extended; checks remain deferred.
- **Next-incomplete navigation (2026-11-11):** added a keyboard-operable shortcut through incomplete criteria in configured order, wrapping around from the current criterion and disabling when there is no other incomplete item. English/Arabic labels and deferred source coverage were added; scoring and save behavior are unchanged.
- **Active-criterion guidance refinement (2026-11-11):** the selected criterion lists separate localized issues for a missing score, a score outside the configured range (including its bounds), and missing evidence only when configured as required. Resolved issues disappear as draft values change. The behavior follows the same completion rules as navigation; the API and save command are unchanged. Deferred source regression was updated; verification remains in the bulk pass.
- **Locale-formatted criteria values (2026-11-11):** displayed score bounds, out-of-range guidance, and fractional criterion weights now use locale-aware digits while retaining up to eight fractional digits. Scoring inputs and comparison values remain unchanged. Extended deferred regression source; browser and bulk verification remain pending.
- **Shared unsaved-work navigation (2026-11-12):** technical assessment drafts now use the shared dashboard navigation guard. Score/evidence/rationale edits and the separate per-bid clarification form register dirty state; the page displays a localized warning. A successful score or clarification command clears only the confirmed work. Technical score fields and clarification inputs lock while their command runs to prevent a committed response from erasing newer edits. No evaluation, clarification, or API contract behavior changed. Deferred source regression was updated; no tests or browser walkthrough were run.
