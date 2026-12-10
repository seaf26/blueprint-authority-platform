---
version: 1
slug: "apps-web-src-app-main-dashboard-layout-tsx"
primary_target: "apps/web/src/app/(main)/dashboard/layout.tsx"
related_targets: ["apps/web/src/app/(main)/dashboard/_components/sidebar/app-sidebar.tsx","apps/web/src/components/app/page-header.tsx"]
---

# Dashboard shell

Scope: the whole signed-in dashboard (header, sidebar, page skeleton) for owner, consultant and contractor staff. Mode: Operate.

Job: always know where I am (company › project › contract › page), switch project or contract from one place, reach every page my role allows, and find every page laid out the same way. Owner pains (9 Dec 2026): project/contract switching; pages look and feel different. Keep the 12 colour themes, corner and sidebar-tone choices, EN+AR, RTL.

## Direction contract

THESIS: The dashboard is one project's route, not a menu. It refuses the category-default long grouped link list with greyed locked items and an in-page contract row.

OWN-WORLD: The person's chosen theme tokens, unchanged. Hairline rules, no card-in-card. Four-step type scale (title, section, body, meta). Status always glyph + word. Sidebar tinted by the person's sidebar tone.

STORY: The visitor sees the place bar, knows the project and contract, opens the stage they need from the route, acts with the one primary button on the page.

FIRST VIEWPORT: Header: place bar `Home › Project ▾ › Contract ▾ › Page` on the start side; search, language, settings on the end. Sidebar inside a project: "← All my work", project name, then the stage line Overview · Design · Tender · Contract · Site · Payments · Records, current stage marked, its pages listed under it. Content: PageHeader (title, status, one primary action), optional section tabs, then the work.

FORM: Place bar + project sidebar, owner-picked option 1 of 3 (listed first, recommended). seed: none (unavailable). Signature move: the project's stages drawn as a station line down the sidebar (done ✓, current ◉, ahead ○), borrowed from transit-diagram wayfinding.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Finish review (9 Dec 2026)

Verdict: ship for owner review. Checked in the browser as owner (ceo@sanabel), consultant (director@kemet) and contractor (bidder@atlas); English and Arabic; phone 375px.
- Place bar names project and contract; nothing locked; stage line shows reach-filtered stages; Design tabs gated by API probes.
- Phone: project name gets the bar, contract switch is in the side menu; no sideways scroll.
- Detector: no findings in apps/web/src.
- Known gap: the practice API (older copy) lists no projects for the consultant, so on that account the place bar says "Choose project" even on a project page. Real API lists appointed projects.
DESIGN.md written at the repo root.
