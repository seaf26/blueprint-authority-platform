# Project Site quality and Consultant SLA dashboard

## Goal

Give current authorized Owner executives a project-wide read of Site inspection outcomes and Consultant response timing for a selected reporting period, plus a current snapshot of open NCRs across authorized Site-active Contracts, with exact links to source inspections and NCRs.

## Authority and scope

- The current authenticated customer account must belong to the Project's Owner company and hold current project-scoped `project.read` authority for `owner-ceo` or `owner-project-manager`.
- Each included Contract must be an active Site Contract in the exact Project, owned by the same Owner company, have a completed current handover, and independently pass the current actor's `contract.read` check for the same allowed Owner role.
- Every source IR must match the current Contract business version and exact current handover ID, revision, and version. Other Contractors, Projects, Contracts, and stale source versions are excluded before counts are built.
- Source links are references only; opening the target workflow rechecks its current record access.

## Current implementation slice

- The report accepts a strict inclusive `from`/`to` calendar-date range, at most 367 dates, in the Project timezone; impossible dates, reversed ranges, and overlong ranges are rejected. An unset timezone uses UTC for display-window boundaries.
- The projection separates open and graded inspections, counts Grades A–D, and emits exact IR/grade-decision references with Contractor company, submission time, decision time, and response-deadline outcome. Every inspection and open NCR count is traceable to the exact versioned source refs in the corresponding report list.
- Consultant SLA is calculated separately from Contractor grade counts; overdue totals exist only under `consultantSla`, not in Contractor quality counts. It uses the existing continuous-hour deadline calculator and verified outage union. Missing configured deadlines are shown as unconfigured and excluded from the configured denominator.
- Reporting-period scope applies to inspection outcomes, consultant SLA metrics, Grade D inspection alerts, and the overdue-response ratio alert. The latter compares overdue responses only with included period IRs. Each alert links to exact source IR refs. No alert mutates workflow state.
- Open manual NCRs are grouped by their recorded severity and linked to their exact Site records as a current snapshot, regardless of issue date. Currently closed manual NCRs are excluded. Open Grade D NCRs are likewise included regardless of issue date using the authoritative closed-decision history and exact linked inspection only when that inspection matches the Contract's current handover ID, revision, and version; a closed decision excludes the NCR. They appear in an explicit `unassigned` bucket because the Grade D NCR contract has no severity field. These snapshot rules do not change the reporting-period scope of inspections, SLA metrics, or period-specific alerts.
- Manual NCRs are included only when their exact `contract_business_version` matches the currently active Site Contract version; old NCR sources are excluded before severity counts, alerts, and links are built.
- A Project-scoped, immutable alert-rule history lets an authorized Owner configure exact manual-NCR severity labels and an integer count threshold together. Both values are unset by default; the critical-NCR alert stays disabled until both are explicitly configured. The report includes only matching open manual NCRs and links each source. Grade D NCRs are excluded because they have no recorded severity. Clearing the rule requires clearing both values.
- The bilingual alert-rule form adds and removes exact severity labels individually. It preserves punctuation such as commas, enforces the API's 20-label/32-character limits in the UI with clear limit guidance, and sends the same exact string list consumed by the scoped API; a comma in a label is not interpreted as a separator.
- While a rule update is in flight, severity labels and the threshold cannot be edited or removed. This prevents a successful response refresh from silently overwriting edits made during the request.
- Rule changes require the current `project.settings.manage` authority plus an Owner role, an expected business version, a command ID, and same-origin CSRF/origin validation. The API writes the version, command receipt, audit, and outbox entry atomically; these settings do not alter NCR, contract, or payment state.
- A malformed or structurally inconsistent persisted alert rule makes the report unavailable with a retryable source error; the reader does not silently treat corrupt configuration as “no alert.”
- The report verifies the current rule against its unique command receipt, audit metadata, and exact scoped outbox event before using it to emit critical-NCR alerts.
- Business versions are bounded to the MySQL unsigned-integer range, reserving the terminal value for the next immutable settings version; the API, same-origin route, and OpenAPI reject an expected version that cannot be incremented safely.
- An exact command retry revalidates the stored result against its immutable rule version, audit record, and scoped outbox event before returning the original receipt. The version, audit, and event timestamps must match. A missing or mismatched source fails with conflict and cannot create replacement history.
- The API is read-only and returns `private, no-store`. No monetary fields, calculations, award decisions, or payment effects are included.
- An English/Arabic project page provides date selection, summary cards, SLA counts, open NCR severity totals, and links to exact authorized records.
- The project-period dates/timezone identifier and user-entered severity labels are isolated with direction-aware bidi boundaries so Latin identifiers and mixed-language labels remain readable in the RTL interface.

## Remaining acceptance work

- The critical-NCR alert can be enabled only after an Owner configures both exact severity labels and a count threshold for the Project. It counts matching currently open manual NCRs in the snapshot regardless of issue date. These values remain unset by default; no global threshold or severity meaning is invented.
- Database-backed regression sources cover older still-open manual and Grade D NCRs in the snapshot, older closed manual and Grade D NCR exclusion, exact Grade D to inspection link, explicit unassigned severity, rule authorization/configure/replay/clear/stale-version behavior, conflict when the replay's outbox source is missing, and Owner Project Manager access using both project and contract reads. Stale manual-NCR Contract versions and Grade D NCRs linked to superseded-handover inspections remain explicitly excluded. Inspection, SLA, and period-specific alert filtering remains tied to the selected reporting dates. Synthetic sources cover these boundaries and remain unrun. Cross-tenant/stale Contract cases, revoked-authority behavior, and alert source-binding cases remain in the bulk verification set. Keep Grade D severity unassigned unless the governing contract defines it.
- Add lifecycle, cross-Company, revoked-grant, stale-version, outage-union, and full source-link regressions; add route/OpenAPI inventory evidence; complete English/Arabic browser acceptance after the coding batch. Strict date validation, Project-timezone UTC-boundary, and alert-threshold regression sources are now present but unrun.
- E-07/BA-E16 remain open until all four acceptance criteria, independent review, and bulk checks pass. Critical-NCR alerting still requires a configured threshold and severity meaning.

## Persisted rule validation

- A configured rule version must have a positive unsigned business version; severity labels and threshold must either both be null or both be present.
- Present labels must be a non-empty JSON list of at most 20 distinct, non-blank strings, each no longer than 32 characters after trimming. The threshold must be an integer from 0 through 1,000,000, matching the command contract.
- Malformed JSON or any structural mismatch returns `503 SITE_QUALITY_SOURCE_UNAVAILABLE` with `private, no-store`; the API must not return a partial report that implies alerting is disabled.
- Regression source: a higher immutable version containing a JSON scalar instead of a severity-label list is rejected as unavailable. Include this source in the deferred API/MySQL bulk pass.
