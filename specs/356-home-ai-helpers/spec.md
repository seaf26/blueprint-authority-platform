# Spec 356: AI helpers row on Home

Owner decision 12 Dec 2026: make the AI helpers easier to find with a shortcut row on Home.

## Decisions
- An "AI helpers" row on Home, under what waits on the person and above their projects.
- One card per helper this person's job can use; each opens the page where the helper lives, at the right form or box.
- The company's AI answers left this month show next to the title.
- Home only for now (no top-bar AI button).
- While the AI is switched off, or the person has no helper, the row is not drawn (no empty boxes).

## Helpers and who sees them
Each helper is listed only where that helper's own availability check lets the person open it.

| Key | Who | Opens |
| --- | --- | --- |
| daily-report | contractor site engineer | Site page, `#site-daily-progress-report` |
| inspection-request | contractor site engineer | Site page, `#site-inspection-request` |
| rfi | contractor site engineer | Site page, `#site-rfi-form` |
| ncr | appointed resident engineer | Site page, `#site-ncr-workflow` |
| ask | owner CEO/PM, consultant project director | project Overview, `#ask-your-project` |
| ask | resident engineer, contractor site manager | Site page, `#ask-your-project` |
| prequal-summary | owner technical evaluator | tender evaluation, `#prequal-answers` |
| boq-suggestions | contractor build-up editors, once the rate library has items | price build-ups |

Each helper shows at most 3 places. Across all helpers, at most 6 contracts, projects or tenders are looked at, so Home stays quick.

## API
`GET /api/v1/assistant/helpers` returns `{available, remainingThisMonth, helpers: [{key, places: [{projectId, contractId, tenderId, projectLabel}]}]}`. It is in site-assistant.yaml. It is read-only: it never calls the AI and uses none of the allowance.

## Tests
- `SiteRfiTest::test_assistant_helpers_follow_each_helpers_own_access`
- `apps/web/scripts/home-ai-helpers.test.mjs`
