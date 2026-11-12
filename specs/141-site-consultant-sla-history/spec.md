# Site Consultant SLA breach history

## Goal and tracker alignment

Implement the missing cumulative read view for E-01 / BA-E08 AC4: a Consultant SLA breach remains visible after its inspection receives a later grade. This is a read-only Site history slice and does not implement P-02 penalty detection, rule configuration, follow-up generation, or fee liability.

## Current implementation and source data

- `site_consultant_sla_breaches` is immutable and unique per original inspection. It stores exact project/contract/version, execution appointment and responsible company, submission time, original due time, outage-adjusted due time, the four-hour escalation boundary, and the time a scheduled scan recorded the breach.
- `ScanSiteNotificationDeadlines::recordConsultantBreach` emits one immutable schema-v1 Site outbox event with the same `consultant-sla-breach` reference. The table is not currently read by an authenticated API or dashboard.
- A later A/B decision is stored in `site_inspection_grade_ab_decisions`; Grade C and D decisions use `site_inspection_grade_c_decisions` and `site_inspection_grade_d_decisions`. Each has an exact inspection request link and decision timestamp. The open inspection queue omits graded requests, so the immutable breach is not cumulatively presented there.
- Existing contract reads use `contract.read` and exact Contract scope (`ReadScopedContract`). Existing Site outage administration is Owner-only and validates current `owner-administrator` authority. The report will use `contract.read`, current Owner company membership, and the exact `owner-administrator` role; it will not broaden Contractor/Consultant reads.
- Synthetic data source: `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php` already constructs SLA configuration, verified outage intervals, overdue scans, breach rows and grade decisions. Tests create disposable fixture accounts; they do not provide browser credentials.
- Existing local browser Owner identity is selected by the local preview configuration; credentials remain in ignored environment files and are not copied into source/specs. For browser review the identity must resolve to the breach's Owner company and hold current `owner-administrator` plus exact-Contract `contract.read`. If no synthetic breach fixture is available locally, defer the browser walkthrough rather than mutate preview contract state or bypass handover.

## Scope

1. Add an authenticated Site read service and `GET /api/v1/contracts/{contractId}/site/consultant-sla/breaches` endpoint.
2. Conceal missing, cross-company, non-Owner, ungranted, or malformed Contract reads with the existing non-disclosing not-found behavior.
3. List only immutable breach rows for the exact Contract and current Contract business version. Return the breach and inspection references, responsible Consultant company, submitted/original due/adjusted due/escalation/recorded timestamps, and any exactly linked later grade and its decision timestamp.
4. Match later grades by exact original `inspection_request_id`. Do not infer a grade from a correction/redo inspection, select a grade from another record, or suppress a breach when an inspection closes.
5. Add strict response validation to the Web adapter and a bilingual, same-origin server-rendered history page on the existing Contract Site SLA workspace. The page uses the established server-side BFF session flow to call the authenticated API; it does not expose a browser-side API route or bearer credential. Show source timestamps and grade as recorded facts; do not compute or label financial lateness, grace thresholds, amounts, warnings, charges, or fee deductions.
6. Provide localized empty, denied/inaccessible, and unavailable states, UTC-localized timestamps, RTL, and bidi-isolated identifiers.
7. Add synthetic API and Web regression sources, but leave all checks unrun for the bulk verification phase.

## Acceptance criteria

- Only an active Owner account from the Contract's Owner company, with current exact-Contract `contract.read` and `owner-administrator` role, can read the report.
- Awarded Contractor, appointed Consultant, foreign Owner, missing grant, guessed Contract ID and malformed Contract ID reveal no report data.
- Each row belongs to the requested Contract/project/current Contract business version and identifies the responsible Consultant company from the immutable breach row.
- Later A/B/C/D outcomes appear only when their decision row points to the exact original inspection ID. Absence of a decision is shown as ungraded; no downstream follow-up grade is substituted.
- The result stays cumulative when the inspection becomes terminal. Repeated reads do not write audits, notifications, outbox records, or other rows.
- API and Web response schemas expose no evidence file IDs, storage paths, account secrets, prices, penalty values, or unrelated company records.
- English and Arabic rendering has correct `lang`/`dir`, localized UTC timestamps, bidi-isolated references, and explicit empty/error states.
- No business-state, migration, permission vocabulary, outage calculation, scanner, notification-delivery, payment, penalty, or contract workflow changes.

## Dependencies and decisions

- Depends on current E-01 immutable breach producer and approved exact-file/record access boundary.
- P-01/P-02 penalty rule version, grace count, follow-up cadence, financial amount, approval, settlement and Consultant fee ledger remain unselected. This read view does not encode or imply any of them.
- Consultant/Resident Engineer access to this cumulative Owner report is not specified and is deliberately not added. Separate presentation can be added after that audience is approved.
- Financial opening, payment effects, SMTP, signatures and production actions remain disabled.

## Expected files

- API: new `ListConsultantSiteSlaBreaches` service and controller; `apps/api/routes/api.php`; Site OpenAPI route/schema and route inventory; `apps/api/tests/Feature/Contracts/ExecutionAppointmentLookupTest.php`.
- Web: `apps/web/src/server/auth/dashboard-data.mjs`, `apps/web/src/server/auth/bff.ts`, `apps/web/src/lib/i18n/dashboard-locale.ts`, Site SLA history page and report component, `apps/web/scripts/site-consultant-sla-history.test.mjs`.
- Project evidence: this spec and checklist; a concise checkpoint in `specs/008-site-contracts/verification.md`. No Notion status change.

## Deferred bulk verification checklist

- [ ] Run serial MySQL API coverage for eligible Owner, denied roles/companies, each Grade A–D link, terminal inspection persistence, empty state, and read-only behavior.
- [ ] Validate API route inventory, Site OpenAPI and phase contract validators.
- [ ] Run Web regression, lint, typecheck and production build.
- [ ] Walk the Owner report in English and Arabic using a dedicated synthetic breach/grade fixture; verify empty, denied and unavailable states.
- [ ] Review the exact code and response schema; keep E-01 In Progress and P-02 Unverified until their full criteria and Owner review pass.
