# Monthly quality report per contract

## Requirement

Every contract gets a quality report for each calendar month, worked out from what was recorded on the site.

Owner answer (9 Dec): there is a page in the app, and an in-app notice when the report is ready. There is no email. The report is information only.

## Acceptance criteria

- **Who:** everyone who reads the contract's site forms can open any month: the owner, the awarded contractor and the appointed consultant. Other people get 404.
- **Months:** months are counted in the project's time zone. A missing or bad month falls back to last month.
- **Inspection requests submitted in the month:**
  - counts by discipline and by grade (A–D, or not graded yet)
  - first-time pass rate: first requests (not resubmissions) graded A or B, out of those graded
  - average hours from submission to grade
- **Materials:** submittals and delivery inspections submitted in the month. Each line shows how many were submitted, answered, passed (accepted or approved, with or without comments) and failed (rejected, not approved, revise and resubmit).
- **Tests and inspections on forms:** the 18 test and checklist forms, counted the same way.
- **Cube tests:**
  - Each cube's strength is worked out again: failing load × 1000 ÷ (length × width). The report shows the average and the lowest.
  - The class strength is read from the "Class and type" text only when it is clear, for example C30, C30/37 (37 is used), fcu 35, 25 N/mm² or 40 MPa.
  - Only a 28-day average below that figure is marked. No other acceptance rule is applied.
- **NCRs (manual and grade D):** how many were opened and closed in the month. Those still open at the month end are listed with their age in days.
- **Concrete poured:** casting reports cast in the month (by "Date cast"), counting trucks not marked rejected, grouped by BOQ line.
- **ITP:** the plan version, done / missing / overdue / not started, and the % of lines met. These figures are as of today, not as of the month end.
- **Page:** `/dashboard/site/quality-report` has a month picker, five headline tiles and the A4 sheet. It is in the sidebar under Workflow.
- **Print:** `/dashboard/site/records/print?kind=quality-report&id=YYYY-MM` prints the sheet on letterhead. The consultant QC, resident engineer and owner signature lines are left blank for signing on paper.
- **Notice:**
  - `site:quality-report:notify` runs hourly. On the 1st of the month, from 08:00 project time, it sends one in-app notice ("Monthly quality report YYYY-MM is ready") with a link to last month's report.
  - Recipients:
    - owner: CEO and project manager
    - consultant: resident engineer and site engineers (current appointment)
    - contractor: director and site manager
  - Months with nothing recorded are skipped. Each person gets it once: the notice key carries the contract and month, and site notices already ignore repeats, so no extra table is needed.
  - `--month=YYYY-MM` sends it by hand.
- English and Arabic.

## Owned implementation

- **API:**
  - `Services/SiteQualityMonthlyReport.php`
  - `Services/NotifySiteQualityReports.php`
  - `Http/Controllers/SiteQualityMonthlyReportController.php`
  - the route `site.quality-report.show`
  - the console command and hourly schedule
  - `RecordSiteNotification` now allows notices that link to `/dashboard/site/quality-report?`
- **Contracts:**
  - the path and schemas in `contracts/openapi/site-forms.yaml`, with a `$ref` in `v1.yaml`
  - a route fixture entry (385 routes)
- **Web:**
  - `lib/site/quality-report.ts` (types, text, sheet)
  - `server/site-quality-report.ts`
  - the page
  - the `quality-report` kind on the records print page
  - the sidebar item, with English and Arabic labels
- **Tests:** `tests/Unit/Site/SiteQualityMonthlyReportTest.php`, covering cube strength and class strength.

## Evidence

- Unit tests pass (33 site unit tests). phpstan is clean on the new files, and pint is applied. validate-contracts, lint-openapi, route/OpenAPI coverage and phase integration pass. Web type check and Biome pass.
- New Cairo practice contract, December 2026:
  - 4 inspection requests (A 2, B 1, C 1), 66.7% passed first time
  - 2 material forms and 7 test forms, all accepted
  - one 7-day cube set averaging 24.6 N/mm² (C30, so not marked)
  - NCRs: 1 opened and 1 closed
  - 18 m³ poured
  - ITP 71.4% of lines met
- The resident engineer, contractor site engineer and project owner can read the report. An owner from another project cannot.
- Sending the December notice by hand reached each listed person exactly once. A second run sent nothing new. The scheduled rule sends nothing on other days.
- Sample PDF: `status/sample-quality-report.pdf`.

## Left open

- What the figures lead to (targets, or a pass rate that triggers action) is not decided. They are shown only.
