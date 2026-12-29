# Spec 369 — Your team (each company sets who does each job)

Owner request 2026-12-17, design approved 2026-12-23 (`status/team-structure-design.html`, version 5).

## Why

Today a company administrator gives each role by hand on the Role access page: one person, one role, one project,
tender or contract at a time. Everyone also sees the whole cycle. The owner finds this complicated.

## Owner decisions

- Each company decides its own team alone. No project or other company can lock or change it (17 Dec).
- The team applies to every new project, tender and contract automatically; a company may still change the team for
  one project afterwards (23 Dec).
- The page must stay very simple: team size, then who does each job (17 Dec, "still complicated" on the detailed
  versions).

## Parts

1. The Your team page, saved per company. *(built)*
2. Access is given automatically from the saved team when the company joins a project, tender or contract. *(built)*
3. Each person sees only their own stages. *(built)*

## Part 1 behaviour

- A company keeps one team per company type it has (Owner, Consultant, Contractor). Platform companies have none.
- A team is a **size** (`s`, `m`, `l`) and, for each job the size shows, the people who do it (zero or more active
  accounts of the same company, at most 20 per job).
- Jobs and sizes are fixed lists in `TeamJobCatalogue`. Each job names the existing roles it stands for
  (`ScopedGrantRoleCatalogue`); no new permissions are added. In a smaller size, the jobs that are not shown are
  folded into a shown job, so every job is always covered by someone. Roles outside
  these jobs (Storekeeper, Equipment Manager, HR Officer, Auditor) are still given by hand on the Role access page.
- The app already refuses to let one person do both sides of two steps inside one company: the owner's technical
  signer cannot make the CEO decision on a drawing, and the consultant who measures a payment claim cannot certify it
  as Resident Engineer. No size folds such a pair into one job, and the page warns when one person is the only one on
  both jobs. The warning does not block saving (the company decides).
- `GET /api/v1/company/team` — any active company account reads its own company's teams, the fixed job lists and the
  company's people. `can_edit` is true for a company administrator.
- `PUT /api/v1/company/team` — a company administrator saves one team:
  `{ company_type, record_version, team_size, assignments: { job_id: [account_id, …] } }`. 403 when not an
  administrator, 409 when `record_version` is stale, 422 for an unknown size or job, a job the size does not show, or a
  person who is not an active account of the company.
- People who are no longer active are left out when a team is read.
- Web: **Company → Your team** (`/dashboard/company/team`), English and Arabic. People who are not administrators see
  the team but cannot change it.

## Part 2 behaviour (automatic access)

- The people named in a saved team get their access by themselves (`TeamAccessSync`). For every place the company takes
  part in — its own company, its projects, tenders and contracts, by the same rule the Role access page uses
  (`CompanyRoleAssignmentOptions::places`) — each person named for a job receives that job's roles there, plus the roles
  of the jobs the team size folds into it, with each role's ready-made permissions. Roles a place does not allow (for
  example a design role the appointment does not authorise) are not given.
- It runs when the team is saved, and when the company joins a new place: project created, tender published, tender
  registered for, contract draft created, contract signed by both sides, design consultant appointed, site consultant
  appointed. A failure in it never blocks that action. Running it again gives nothing twice.
- Owner decision 23 Dec 2026: this is automatic, with no question per project.
- Change for one project: access given or removed by hand on the Role access page is left alone. Access the team gave
  and an administrator then took back on one place is not given again while the person stays on the job.
- When someone no longer does a job (removed from it, the size changed, or the account is no longer active) the access
  the team gave them for it is taken back everywhere. Access given by hand is never taken back by the team.
- Team access lasts five years and is renewed by the next run after it ends. Every grant and removal is written to the
  access history like one made by hand (`company-team:<company id>` as the authority).
- Contractor: whoever the team names for tenders (job `cm`, or the director in a small team) may register the company
  for a tender it can see, the same way a director or company administrator already can. The team gives tender access
  only on tenders the company has registered for, not on every open tender.
- Different people: the team may give one person both jobs of a pair the app keeps apart (owner technical signer and
  CEO, consultant QS and Resident Engineer). The app still refuses the second action on the same item; the page warns.
- `PUT /api/v1/company/team` also returns `access_changes: { given, removed }`.

- Whole-company roles given by hand reach every place through `CompanyWideRoleSync`. It leaves out company-level roles
  that came from the team, so a place taken back by hand stays taken back.
- Changing a site engineer's disciplines replaces the role; the team keeps track of the new one, so leaving the job
  still takes it back.

## Part 3 behaviour (your own stages)

- The team read returns `my_jobs` per company type: the reader's jobs, with the jobs folded into them.
- The project side menu and the stage tiles on Home and the project Overview show only the stages those jobs take
  part in. Overview, Records and the stage you are on always stay. Handover counts as Contract.
- "Show all stages" under the menu stages brings the rest back ("Show only my stages" hides them again); the choice
  is kept in the `ba_all_stages` cookie.
- No saved team, or no job for the reader: every stage shows, as before. A tender role is not filtered.
- This hides links only. Access is unchanged, and the sections in the Overview page body are not filtered.

## Not yet

- A screen on the Your team page for a different team on one project; for now that is done on the Role access page.
