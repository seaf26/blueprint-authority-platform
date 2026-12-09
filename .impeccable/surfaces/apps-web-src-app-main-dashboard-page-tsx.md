---
version: 1
slug: "apps-web-src-app-main-dashboard-page-tsx"
primary_target: "apps/web/src/app/(main)/dashboard/page.tsx"
related_targets: ["apps/web/src/app/(main)/dashboard/_home/role-home.tsx"]
---

# Home (dashboard)

Scope: the signed-in Home at /dashboard for owner, consultant and contractor accounts. Visitor mode: Operate.

Audience and job: each person, each morning, learns what needs them today and acts on it; then picks up unfinished work. Numbers and charts support, never lead.

Constraints: follows the person's chosen colour theme (12 themes, corners, sidebar tone), so all colour comes from theme tokens plus status colours; English and Arabic equal, right to left in Arabic; status always icon + word + colour; budget only for the owner company; only the person's own unfinished drafts and own actions.

Unresolved: how the brief sentences are generated in Arabic (template per item type, not free text); whether the brief may mention people by name.

## Direction contract

THESIS: Home opens with a written morning handover, three short sentences that say what matters today and link straight into the work. It refuses the category default of a stat-tile row over a generic task list.

OWN-WORLD: The site manager's handover note. Theme ground and ink, one readable sans (Geist / the app's Arabic face) at a large reading size for the brief, tabular numerals for every figure and date, hairline rules, status in its own colour with a drawn icon and a word. No cards around the brief, no eyebrow labels, no sparklines or rings.

STORY: The person reads the brief and knows today's risk in ten seconds, clicks a linked phrase to act, sees the full waiting list below in due order, and finds unfinished drafts and the few numbers that matter in a quiet right column.

FIRST VIEWPORT: Date line and the brief (24 px, max 62ch) across the top two-thirds of the content width; below it, left: "Waiting on you" table (due, item, project, from); right column 320 px: "Where you left off" (drafts on this device, own last actions), then two figures with simple bar charts. Primary action is the first link in the brief.

FORM: Morning brief, position 3 of 7 on the ranked list; seed:9ecebab0aabcdf84.

SIGNATURE: Linked phrases inside the brief are the doors: every figure and record named in a sentence is a link to that record, underlined at rest, and the same item is marked in the list below on hover.
