# Spec 368 — HR part 1: people and their papers

Owner request 2026-12-23 ("Start part 1"), from the approved HR design (eight parts). Attendance, daily workers, leave,
overtime, loans, payroll and labour cost are later parts and are not here. This spec holds no money.

## Owner decisions used here (2026-12-23)

1. Any company can switch HR on for its own staff. Built and tested with a contractor first.
2. The phone never records location.
3. ID papers and ID numbers are seen by the HR Officer and the person only, and every opening is recorded.
4. People without a sign-in can have a record and do not count in the price plan.
5. When a safety paper ends the Site Manager is warned; nothing is blocked.

## Defaults chosen (owner may change)

- New role: HR Officer (`hr-officer`), for Owner, Consultant and Contractor companies, given for the whole company on
  the Role access page. Nobody covers it: a company administrator or director without the role sees no papers. An
  administrator cannot give the role to themselves (existing rule).
- The company administrator switches HR on and off. Off hides everything and deletes nothing.
- Reminders at 60, 30 and 7 days before a paper ends, and when it has ended. In the app only (the bell), no email yet.
- A paper is valid through its "valid until" day, by the date in Egypt.
- A new paper replaces the old one; the old one stays as history. Removing a paper (added by mistake) erases its file and
  its number for good; the history keeps only that it was removed.
- Files and paper numbers are encrypted where they are stored. PDF, JPEG or PNG, 5 MB at most.
- A person who left is marked with the leaving date, never deleted. How long papers must be kept is a question for the
  labour-law adviser; until answered nothing is deleted automatically.
- Bank account belongs to payroll (part 7).

## Who sees what

| Person | Sees | Changes |
| --- | --- | --- |
| HR Officer | every record, paper, number and history of the own company | yes |
| The person (linked sign-in) | own record, papers, numbers, and who opened them | asks for a correction |
| Anyone else in the company | name and job of people working there now | no |
| Company administrator | the same, and the on/off switch | the switch only |
| Site Manager of the person's project | the same, and "a safety paper has ended" with the person's name | no |
| Any other company, the project owner included | nothing (404) | no |

Nothing is written to the project activity log, team chat, exports, AI helpers or the daily email. Pages and files are
never kept on the device.

## Data (no triggers; live MySQL refuses them)

- `company_hr_settings`: one row per company, on or off.
- `company_people`: name and job in Arabic and/or English, project, start date, leaving date, optional linked account
  (one record per account).
- `company_person_papers`: one row per file or date. `series_id` joins a paper and its replacements; `state` is current,
  replaced or removed.
- `company_person_corrections`: what the person asked to correct (encrypted) and HR's answer.
- `company_people_history`: append-only; who did or opened what and when. Names of changed fields, never the values.

## API (contracts/openapi/company-people.yaml)

- `GET /api/v1/company/people`, `GET|PUT /api/v1/company/people/settings`, `POST /api/v1/company/people`
- `GET|PUT /api/v1/company/people/{personId}`
- `POST /api/v1/company/people/{personId}/papers`
- `PUT /api/v1/company/people-papers/{paperId}`, `POST …/commands:remove`, `POST …/commands:show-number`,
  `GET …/content`
- `POST /api/v1/company/people/{personId}/corrections`, `POST /api/v1/company/people-corrections/{correctionId}/commands:decide`

## Screens (English and Arabic)

- Company menu → People. Shown while HR is on, and to the company administrator while it is off.
- HR Officer: counts, search, one card per person, add a person. Colleagues: names and jobs.
- Person page: details, papers with status, corrections, history.
