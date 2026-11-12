# Site daily progress reports

## Source and status

- **Parent work item:** E-05, BA-E12 — Record daily progress.
- **Authority:** `01_Requirements/Blueprint_Authority_User_Stories.md`, BA-E12 AC1–4; current Site module boundaries in `specs/008-site-contracts/spec.md`.
- **Status:** implementation brief for local work; not owner-accepted and does not close E-05 or BA-E12.
- **Current code baseline:** `feature/dashboard-login-action-gates` at `eacc924a9a18b895b1e87480dfb3854ac8e0a690`, with existing dirty work preserved.

## Goal

Let an authorized Contractor Site Engineer record daily progress against an exact Contract, let authorized Owner and Consultant staff read only reports for contracts in their scope, and retain every issued version when a report is corrected.

## Required behavior

1. Record the exact Contract, report date, weather, labour count, equipment, completed and ongoing activities, issues, delays, photographs, author, and server submission time.
2. Keep incomplete reports in draft. A submission attempt identifies missing required fields and does not issue an incomplete final report.
3. Scope reads to the exact Contract and current company grants. Another Contractor must not read a report.
4. A correction after issue creates a linked revision with its own author, server time, and reason. The previously issued content remains readable and unchanged.

## Module and data boundaries

- Site owns report state, revisions, audit records, idempotency receipts, and Site outbox events.
- Contracts provides the exact current active Contract and completed handover/readiness facts. Site does not activate Contracts or write Contracts tables.
- Identity & Access supplies the current account, company, grants, and contract scope. The server derives actor and ownership; the browser cannot supply them.
- Controlled Evidence owns immutable photograph FileVersions. Site stores exact references and returns opaque IDs only; no storage locator is exposed.
- MySQL is authoritative. Each report transition, audit, receipt, and outbox event commits in one transaction.

## Out of scope

No inspection grade, accepted quantity, IPC, penalty, SLA, delay-liability decision, notification recipient/delivery, contract variation, or automatic work acceptance is inferred from a daily report. This slice does not add payroll or inventory.

## Verification evidence required

- MySQL feature tests for active-contract and company/role scope, draft-to-issued completeness, exact private photograph pins, Contractor isolation, immutable revision history, idempotent retries, concurrent edits, audit/outbox atomicity, and rollback.
- Next.js BFF and dashboard tests for session/CSRF boundaries, strict payloads, useful validation errors, scoped empty/error states, and issued revision history.
- Site contract/OpenAPI checks, PHP formatting/static analysis, web lint/typecheck/build, and `git diff --check`.

## Requirements still not supplied

The product story names report fields but provides no units, length bounds, enumerations, or maximum photograph count/size. Use only existing platform upload limits and narrow technical validation; do not invent business thresholds. Treat report date as a date-only value. Use an explicit empty value for “none” where a list is otherwise required. Report-local timezone, if needed for display, comes from existing project configuration; do not create a new timezone policy here.

## Follow-up coding checkpoint — date-only report display

- **Base revision:** `2df462d` on `dev`.
- **Gap:** the Site period report formatted date-only report dates using the project timezone. For projects west of UTC, the date-only value could display one calendar day early.
- **Implemented:** date-only values now format in UTC to preserve their recorded calendar date, while timestamps continue to format in the configured project timezone. Impossible date-only inputs are rejected by a calendar round-trip check and remain unchanged. English and Arabic share the same rule.
- **Regression source:** `apps/web/scripts/site-period-report.test.mjs` covers west/east project zones, Arabic formatting, timestamp timezone behavior, a valid leap day, and an impossible calendar date. No test was run.
- **Checks:** after the formatter review fix and leap-day regression, `git diff --check` passed. No PHP files were touched; no tests, lint, typecheck, build, contract validation, or browser walkthrough were run. BA-E12 and E-05 remain open.
