# PL-08 partial: Owner Site-quality portfolio summaries

## Scope

Add date-selected Site-quality summaries to the permitted-project dashboard. The UI is scoped to the permitted projects returned on the current page and uses the existing authorized project Site-quality dashboard BFF read. This is one bounded PL-08 slice and does not complete PL-08.

## Acceptance

- Report requests happen only after an explicit submit with valid inclusive calendar dates, in order, spanning no more than 367 days. No reporting period is prefilled. Reset clears dates and displayed results.
- Project-list filters, cursor pagination, project links, and create-project action remain available and unchanged in behavior.
- Only successful reports whose project, date period, counts, and source timestamp validate are displayed. Denied, unavailable, malformed, and unconfigured report sources never become zero-count cards. Mixed results have a localized partial indicator; denied and unavailable aggregate states are localized.
- Each displayed project has its own returned `data_as_of` timestamp, localized counts, project label, and a link to `/dashboard/projects/{id}/site-quality?from=...&to=...`. The UI does not imply one shared snapshot.
- Portfolio counts link individually to matching report detail anchors; open NCR has a stable section anchor and inspection detail anchors are opened on arrival.
- The report page honors an exact valid inclusive `from`/`to` query period and auto-loads it. Missing, duplicate, malformed, reversed, or overlong query dates use the existing default window.
- Portfolio report reads run sequentially through the existing same-origin BFF route to avoid concurrent session-refresh races. Each successful result retains its submitted period, so editing date inputs cannot alter its detail links.
- The BFF preserves the API policy and validates/projects the existing metadata timestamp. No module table access, shared cache, or API contract change is introduced.
- English and Arabic copy, RTL layout, locale-formatted numbers/dates, and keyboard-accessible date submit/reset controls are present.

## Deferred verification

Focused source regression: `apps/web/scripts/permitted-project-site-quality-summaries.test.mjs`. Do not mark this slice or PL-08 complete until the parent performs independent review and the coordinated checks. This checkpoint runs `git diff --check` and local TSX syntax parsing only; tests, lint, typecheck, build, and browser checks are not run.
