# Site Alerts and Period Reports Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add role-scoped in-app Site alerts and a printable daily/weekly report for one selected contract.

**Architecture:** Build alert and report projections from existing session-protected Site queues. Add focused API projections only where needed for report detail/evidence, then add bilingual Site UI and a multipage print view.

**Tech Stack:** Laravel API, Next.js App Router, TypeScript/React, existing dashboard BFF, Node test runner, PHPUnit, Biome.

**Spec:** `specs/113-site-alerts-and-period-reports/spec.md`

## Global Constraints

- Alerts and reports are read-only and contract-scoped.
- Existing Site authorization and file-delivery checks remain authoritative.
- Email delivery remains disabled.
- English and Arabic are supported, including RTL.
- Missing or inaccessible source queues are shown as partial, never as zero.

## Review Focus

- Wrong date window: both dates included; reversed or invalid ranges rejected before queries.
- Role leakage: report/alert records and exact file references remain limited to current authorized queues.
- Missing queue: report renders an unavailable section rather than inventing an empty result.
- Print pagination: long reports can span pages and controls do not appear on paper.
- Arabic layout: localized labels and RTL direction remain usable in alert and print views.

---

### Task 1: Alert projection and Site UI

**Files:**
- Modify: `apps/web/src/app/(main)/dashboard/site/site-command-center-model.mjs`
- Modify: `apps/web/src/app/(main)/dashboard/site/site-command-center.tsx`
- Modify: `apps/web/src/lib/i18n/dashboard-locale.ts`
- Test: `apps/web/scripts/site-command-center.test.mjs`

**Interfaces:**
- Consumes existing authorized Site queues already loaded by `SiteCommandCenter`.
- Produces `deriveSiteAlerts(data, now)` returning alert items categorized as `assigned`, `returned`, `approved`, or `overdue`, each with a current workflow URL.

- [x] Write tests for exact category derivation, overdue date boundaries, and links to current workflow anchors.
- [x] Run `node --test scripts/site-command-center.test.mjs` and verify expected RED.
- [x] Implement alert derivation and localized Site alert summary in the existing command center.
- [x] Verify focused tests and Biome.

### Task 2: Period report data and print view

**Files:**
- Create: `apps/web/src/app/(main)/dashboard/site/report/page.tsx`
- Create: `apps/web/src/app/(main)/dashboard/site/report/site-period-report.tsx`
- Create: `apps/web/src/app/(main)/dashboard/site/site-period-report-model.mjs`
- Modify: `apps/web/src/app/(main)/dashboard/site/page.tsx`
- Modify: `apps/web/src/app/globals.css`
- Modify: `apps/web/src/lib/i18n/dashboard-locale.ts`
- Test: `apps/web/scripts/site-period-report.test.mjs`

**Interfaces:**
- Consumes `projectId`, `contractId`, start/end dates, existing Site queues, issued daily-report summaries, and scoped daily-report detail reads.
- Produces a printable project/contract report with progress, issues, inspections, actions, source links, and partial-source states.

- [x] Write date-window and partial-data tests for the report model and print-root wiring.
- [x] Run `node --test scripts/site-period-report.test.mjs` and verify expected RED.
- [x] Implement daily/weekly period controls, report sections, protected source links, and a multipage print root.
- [x] Add a Site command-center link to the report with the selected project and contract context.
- [x] Verify focused tests, Biome, typecheck, and production build.

### Task 3: API/BFF report detail safety and verification

**Files:**
- Modify only if required: `apps/api/app/Modules/Site/Services/ListScopedDailyProgressReports.php`, `apps/web/src/server/auth/dashboard-data.mjs`, `apps/web/src/server/auth/dashboard-data.d.mts`, and relevant daily-report route.
- Test: `apps/web/scripts/dashboard-data.test.mjs`; focused API feature test if API projection changes.

**Interfaces:**
- Any new report field must be a validated allowlisted projection; private object storage metadata is never returned.
- Evidence links must resolve through existing authorization-checked delivery routes.

- [x] Add a failing safety test before any API/BFF projection change.
- [x] Implement only the minimum report fields needed for the printable summary.
- [x] Run the complete web foundation suite, typecheck, production build, OpenAPI validation, and PHP syntax checks. The focused PHPUnit execution did not emit output for 2.5 minutes and was interrupted; API behavior remains unverified by PHPUnit in this run.
- [x] Mark tasks complete with the exact verification result.

## Delivered Behavior and Limits

- Alerts are a live, role-authorized Site queue summary, not persisted notification records; opening or refreshing the Site command center recomputes them. No email or background delivery is enabled.
- The report is contract-scoped and bilingual. Its date range can be set to a day or week; it can also accept a custom inclusive range. Missing source queues are called out as partial.
- Daily-report photos stream through a new private, exact-file delivery path and are audited. The printable report links to photos and relevant Site workflows.
- The API report-summary projection returns all authorized issued report summaries so historical date selection is not silently limited to the newest week.

## Follow-up: Persistent In-app Notifications

- [x] Add a recipient-scoped notification table with deduplication and per-user read timestamps.
- [x] Record RFI assignment, meeting-action assignment, inspection approval/return, and contractor drawing approval/return notifications transactionally with each source workflow.
- [x] Add a scheduled overdue scan for meeting actions, inspections, and open manual NCRs.
- [x] Add current-grant/appointment checked inbox and read command routes, the session-bound web routes, and a 30-second localized inbox refresh in the command center.
- [x] Add OpenAPI route documentation and update feature constraints/specification.
- [x] Verify the web foundation suite (160 passed), typecheck, production build, Biome, PHP syntax, scheduler/route registration, OpenAPI lint, and API route/OpenAPI coverage.
- [x] Extend the focused Site RFI feature path to assert notification persistence, inbox visibility, and read acknowledgement. Its 13 assertions completed, but PHPUnit reported an existing MySQL migration teardown error because `tender_technical_recommendation_items` still references `tender_technical_recommendations`.
- [x] Commit and push the implementation to GitHub and the configured local mirror.

Limits: no email or external push channel; background scans require Laravel's scheduler to run. The open inbox scans its selected contract while the page is active.
