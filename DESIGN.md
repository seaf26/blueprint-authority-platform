---
name: Blueprint Authority
description: One project, one record. The signed-in dashboard for owner, consultant and contractor staff.
colors:
  background: "#fafaf8"
  foreground: "#141413"
  card: "#ffffff"
  primary: "#141413"
  primary-foreground: "#fafaf8"
  muted-foreground: "#5c5c57"
  border: "#e3e3de"
  destructive: "#a3261c"
  dark-background: "#121211"
  dark-foreground: "#f5f5f2"
  dark-card: "#1b1b1a"
  dark-border: "#2c2c2a"
typography:
  page-title:
    fontFamily: "Geist, var(--font-arabic), sans-serif"
    fontSize: "1.75rem"
    fontWeight: 600
    lineHeight: "2.25rem"
  section-title:
    fontFamily: "Geist, var(--font-arabic), sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
  body:
    fontFamily: "Geist, var(--font-arabic), sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
  meta:
    fontFamily: "Geist, var(--font-arabic), sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
rounded:
  base: "0.625rem"
spacing:
  card: "1.25rem"
  content-x-phone: "1rem"
  content-x: "2rem"
  page-header-bottom: "1.5rem"
components:
  section-tab-active:
    textColor: "{colors.foreground}"
    borderBottom: "2px solid {colors.foreground}"
  route-stage-current:
    backgroundColor: "{colors.primary}"
---

# Blueprint Authority dashboard

## Overview

An Operate surface: staff come to finish work on one construction project. The colours above are the default theme only. People pick one of 12 colour themes, a corner style and a sidebar tone, and that choice follows their account (`styles/personal-style.css`, `styles/presets`). Never hard-code a colour; use the theme tokens. English and Arabic are equal: every label lives in `lib/i18n/dashboard-locale.ts`, and every layout must work right to left.

## Shell (owner picks: 9 Dec 2026 "Place bar + project sidebar", 10 Dec 2026 "one menu")

- **Place bar** (`_components/header/place-bar.tsx`) in the header: `Home › Project ▾ › Contract ▾ › Page`. This is the one place to switch project or contract. Contracts are named "Contract N · state" because the API gives them no title. On a phone the bar shows only the project; the contract switch moves into the side menu.
- **Sidebar, one menu on every page** (`_components/sidebar/app-sidebar.tsx`, `nav-main.tsx`), top to bottom:
  - The person's own work, with no heading: Home, Projects, and "Tenders" (their own tender lists, shown only when a role gives them one).
  - The chosen project (`project-route-nav.tsx`, built from `navigation/sidebar/project-route.ts`): the heading "Project", the project name, then its stages drawn as a station line: Overview · Design · Tender · Contract · Site · Payments · Records. The current stage is filled and its pages are listed under it. The block is there whenever a project is chosen, also on Home, and absent when none is.
  - A quiet, foldable Company group.
  - Each page marks exactly one entry: Home, Projects, a project stage or page, or a company page.
  - What a project's stages show depends on how the person reaches it: tender-only reach shows only Tender; contract-only reach shows Contract, Site and Payments.
  - Stage icons live in `navigation/sidebar/project-stage-icons.ts` and are shared with the Home tiles. No menu entry reuses one, so the folded icon rail never shows an icon twice.
- **Home leads into the project.** Each project card on Home lists the project's stages as tiles (same names, order, icons and links as the menu), with live figures where the person can read them. A list with nothing in it is left out, not drawn as an empty box.
- **Nothing is shown locked.** A link appears only if the person can open the page. A stage that needs a contract links to the project's contract list.

## Page skeleton

Every page has the same layout:

1. `PageHeader` (`components/app/page-header.tsx`):
   - a trail of linked parent records, shown only when there are any (the place bar already names the page);
   - one h1 at 1.75rem;
   - a description;
   - at most one primary action at the end;
   - a hairline rule underneath.
2. Optional `SectionTabs` (`components/app/section-tabs.tsx`) for sibling pages. Design uses them for Drawings, Review, Comments, Transmittals, Approval log, Review times, CEO decisions and Team workload, each shown only when the API lets the person open it.
3. The work. Content is centred at 1200px max for working pages, narrower for reading pages.

`styles/dashboard-page.css` (scoped to `[data-dashboard-content]`) sets the card rhythm:

- Cards: padding 1.25rem, theme border, radius-lg.
- A card inside a card loses its frame and becomes a section with a hairline rule above it.
- Table headers: 0.75rem, 600 weight, muted.

## Do / don't

- Do show status as glyph + word, never colour alone.
- Do keep 44px touch targets on phones.
- Don't add page-level back buttons or eyebrow labels; the place bar and the header trail do that job.
- Don't put a contract or project picker inside a page.
- Don't edit `components/ui/`; restyle through scoped CSS.
