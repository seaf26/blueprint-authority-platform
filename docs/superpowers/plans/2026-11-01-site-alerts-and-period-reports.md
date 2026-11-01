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

- Site alerts are durable, recipient-scoped notifications with per-user read state. Workflow events are recorded transactionally; overdue records are materialized by the scheduled scanner. Reads and streams re-check current authority. No email or third-party push delivery is enabled.
- The report is contract-scoped and bilingual. Its date range can be set to a day or week; it can also accept a custom inclusive range. Missing source queues are called out as partial.
- Daily-report photos stream through a new private, exact-file delivery path and are audited. The printable report links to photos and relevant Site workflows.
- The API report-summary projection returns all authorized issued report summaries so historical date selection is not silently limited to the newest week.

## Follow-up: Persistent In-app Notifications

- [x] Add a recipient-scoped notification table with deduplication and per-user read timestamps.
- [x] Record RFI assignment, meeting-action assignment, inspection approval/return, and contractor drawing approval/return notifications transactionally with each source workflow.
- [x] Add a scheduled overdue scan for meeting actions, inspections, and open manual NCRs.
- [x] Add current-grant/appointment checked inbox, read-all and preference routes, session-bound web routes, and localized English/Arabic controls.
- [x] Add OpenAPI route documentation and update feature constraints/specification.
- [x] Verify the initial web foundation suite (160 passed), typecheck, production build, Biome, PHP syntax, scheduler/route registration, OpenAPI lint, and API route/OpenAPI coverage.
- [x] Extend the focused Site RFI feature path to assert notification persistence, inbox visibility, and read acknowledgement. Its 13 assertions completed, but PHPUnit reported an existing MySQL migration teardown error because `tender_technical_recommendation_items` still references `tender_technical_recommendations`.
- [x] Commit and push the implementation to GitHub and the configured local mirror.

Limits: no email or external push channel; background scans require Laravel's scheduler to run.

## Task Brief: Notification Controls and Live Delivery

- **Task ID:** SITE-NOTIFICATIONS-02
- **Base revision:** `abba584d283e515b7b705230101210a4f53f413f`
- **Goal:** Expand Site notification events; add inbox filter, mark-all-read, and per-category mute controls; repair PHPUnit migration teardown and prove revoked grants hide old notifications; replace the 30-second browser poll with an authenticated live stream.
- **Owned scope:** Site notification schema/services/controllers and workflow hooks; web notification inbox/BFF route; Site OpenAPI and route inventory; targeted API/web tests; this plan and Site alert spec.
- **Required contracts:** Existing Site permission IDs, current scoped grants/appointments, Site workflow event/outbox behavior, session-bound BFF and CSRF conventions, Laravel scheduler contract, `contracts/openapi/phases/site.yaml`.
- **Required checks:** Focused API feature tests including authorization revocation; web foundation tests; typecheck, Biome, production build; PHP syntax and route/scheduler checks; OpenAPI lint and route coverage; verify the streaming lifecycle and reconnect behavior.
- **Decision:** Use native SSE after confirming there is no installed Laravel broadcaster, WebSocket runtime, or existing socket client; no provider or package added.
- **Execution:** One visible implementation worker, followed by a fresh independent verification worker; integrate and resolve findings before accepting.

### SITE-NOTIFICATIONS-02 Delivery

- [x] Added transactional notifications for RFI answers, meeting-action completion, and manual-NCR responses; retained existing assignment, return, approval, and overdue producers.
- [x] Added category filtering, mark-all-read, and account-and-contract-scoped muted-category preferences, with English/Arabic controls.
- [x] Repaired tender technical recommendation migration teardown order and added focused tests proving that revoked grant or expired execution appointment prevents persisted notifications from being returned.
- [x] Replaced browser polling with authenticated native SSE. The session-bound BFF stream rechecks current authorization each tick, emits revocation, ends after 25 seconds, and the browser's EventSource reconnects and closes on unmount.
- [x] Updated OpenAPI and route inventory for read-all, preferences, and streaming routes.
- [x] Synchronized the committed public-route inventory to 169 current Laravel routes; updated the outdated Tender deferred-route assertion to allow the existing technical-recommendation workflow while keeping financial/award/LOA paths deferred.
- [x] Documented the existing technical-recommendation routes in the Tender OpenAPI phase and aggregate API document using technical-only fields; added route-coverage regression tests.
- [x] Applied the notification preference migration to the local development database.
- [x] After owner approval, refreshed the three Tender OpenAPI evidence hashes in PL-01 and its catalog fingerprint; kept unrelated evidence pins unchanged.

**RED observed:** `node --test scripts/site-command-center.test.mjs` failed while the old 30-second poll remained; `node --test scripts/dashboard-data.test.mjs` failed before the new control exports existed.
**GREEN observed:** final verification reported web foundation 163/163, web notification/technical-review tests 128/128, typecheck and production build, feature-file Biome, 38 Laravel feature tests with 378 assertions, OpenAPI tests 40/40, route inventory, PHP syntax/Pint, OpenAPI lint, and route/OpenAPI coverage passing.
**Verification limits:** focused PL-01 tests pass 13/13; the full `contracts npm test` passed 450/450 on the required Node 22 runtime. `contracts npm run validate` still exits 1 on four pre-existing, unreviewed evidence findings (Tender SUB04 assertion and the Contracts test/schema/fixture); it separately reports 19 accepted review-required drift warnings. Those pins remain unchanged. The Site evidence still names an outdated inspection operation. A live browser-to-API SSE session was not run. No production migration or deployment was performed.
- [x] Run the fresh independent verification worker, resolve confirmed findings, and re-check the final route/OpenAPI changes.
- [x] Commit and push the verified implementation to GitHub and the configured local mirror.
