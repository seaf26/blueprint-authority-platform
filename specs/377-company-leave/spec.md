# Spec 377 — HR part 4: leave

Owner request 2026-12-30 ("we need to move forward to HR"), from the approved HR design. Needs specs 368 (people) and 371
(attendance), and HR switched on. **Nothing about pay is worked out here**; payroll is part 7. Daily-paid workers
(spec 373) are not part of it.

**No legal number or rule is built in.** The list of leave types starts empty. The company enters its own types and days,
and the screen says that the company is responsible for checking them with its adviser.

## Owner decisions used here

1. A person asks on the phone or computer and sees the days left.
2. The person's own manager sees which of the person's tasks fall on those dates and who covers, then agrees or refuses
   with a reason. The HR Officer confirms the days.
3. Approved leave shows in attendance by itself.
4. The leave reason and a health paper are read by the HR Officer and the person only. The manager sees "on leave" and
   the dates. Colleagues and other companies see nothing. Nobody approves their own request.
5. Any company with HR switched on can use it.

## How it works

- **Leave types.** The HR Officer enters a name, the days a year (or "no yearly amount"), which days of the week are not
  counted, whether a paper is asked for, and the year it starts. A director confirms or refuses. Whoever entered it cannot
  confirm it. Until then nobody can ask for that type. A change is a new entry: the confirmed one counts until the new
  one is confirmed, and nothing is overwritten.
- **Days of a person.** Someone whose record says they started before the year gets the confirmed days of the type. For
  someone who started during the year, or whose start date is not known, the app does not guess: HR enters the days.
  HR can add or take off days at any time, always with a reason. Every line stays in the history.
- **End of the year.** Nothing is carried over and nothing is dropped by the app. Last year's days left stay visible to
  HR, who adds them to the new year by hand when the company decides to.
- **Asking.** Type, first and last day, optional reason, optional paper, optional name of a colleague who covers. The
  dates must be in one calendar year. More days than are left is refused, and so are dates that overlap another request.
- **Manager.** Sees dates, number of days, the open staff tasks due on them, and the suggested cover. Agrees (and may name
  another cover) or refuses with a reason. If tasks are due and nobody covers, that has to be confirmed once.
- **HR.** Sees type, reason, paper and days left. Confirms the number of days, which may be lower than the app counted
  (a public holiday, for example) with a reason, or refuses with a reason. It cannot be confirmed below zero days left.
- **Afterwards.** The person can withdraw a request until it is approved, and approved leave until the day before it
  starts. After that HR can end it early or cancel it, with a reason.
- **Attendance.** On a day of approved leave the person is shown as on leave and does not have to be marked before the day
  is closed; closing writes the mark. A day already marked absent becomes "on leave", with the old mark kept. A day the
  person was marked present is not changed: HR is shown it.

## Who answers

The manager is the first of these that exists, never the person themselves:
1. the person HR chose for them; 2. the Site Manager (consultant: Resident Engineer) of their project;
3. a director of the company; 4. an HR Officer.

HR's step is done by an HR Officer, never for their own leave or their own days. For the only HR Officer a director does
it: sees the type and the days left, but not the reason or the paper. If nobody is left to answer, the request cannot be
sent and says that HR must choose a manager.

"Director" is the Contractor Director; for a consultant the Project Director; for a project owner the CEO.

## Defaults chosen (owner may change)

- The manager sees neither the type nor the days left: a type such as sick leave says something about health.
- The person who covers is told whose tasks they cover, from when to when, and which tasks. Not that it is leave.
- Only open **staff tasks** with a due date in the leave are listed. They are not handed over by the app.
- Whole days only. The leave year is the calendar year.
- A person can ask up to 31 days back (someone who was ill asks afterwards). HR can enter any day of this year and last.
- HR can enter a request for a person without a sign-in. Whoever entered it cannot be the one who agrees.
- A waiting request already holds its days, so two requests cannot use the same days.

## Still open, for the labour-law adviser

1. Which leave types must exist, and how many days a year for each? Does it change with years of service or age?
2. Do weekly rest days and public holidays inside a leave count as leave days?
3. What happens to unused days at the end of the year: kept, for how long, paid, or lost?
4. How are days worked out for someone who starts or leaves during the year?
5. Is the leave year the calendar year, or does it run from the day the person started?
6. Must there be a waiting time before the first leave, or a longest leave in one go?
7. For which leave may a paper be asked, what may the company keep of a health paper, and for how long?
8. Can a company refuse or move each type of leave, and must it do so in writing?

## Who sees what (own company only; any other company, the project owner included, gets 404)

| Person | Sees | Does |
| --- | --- | --- |
| The person | own requests, reason, paper, days left | asks, withdraws |
| The manager | name, dates, number of days, tasks due, cover | agrees, refuses |
| HR Officer | everything of everyone but may not answer their own | enters types and days, confirms, ends early, cancels |
| Director | leave types; for the only HR Officer, type and days left, not the reason or paper | confirms types |
| Who covers | whose tasks, from and to, the tasks | nothing |
| Company administrator, colleagues | nothing | nothing |

Nothing is written to the project activity log, team chat, exports, AI helpers or the daily email.

## Data (no triggers)

`company_leave_types`, `company_leave_type_versions`, `company_leave_managers`, `company_leave_day_entries` (append-only),
`company_leave_requests` (reason and refusal encrypted; the paper is encrypted on the private disk), `company_leave_history`
(append-only; never a reason in plain text).

**Place left for payroll:** part 7 reads approved requests. Nothing here says that a day is paid or unpaid.

## API (contracts/openapi/company-leave.yaml), under `/api/v1/company/leave`

- `GET /`, `POST /requests`, `GET /requests/{id}`
- `POST /requests/{id}/commands:agree|refuse|confirm|withdraw|cancel|end-early`
- `GET|POST /requests/{id}/paper`, `POST /requests/{id}/commands:remove-paper`
- `GET|POST /types`, `POST /types/versions/{versionId}/commands:decide`
- `GET /people?year=`, `GET /people/{personId}?year=`, `POST /people/{personId}/days`, `PUT /people/{personId}/manager`

## Screens (English and Arabic)

Company menu → Leave: own leave and requests to answer; People and days (HR); Leave types (HR and directors).
Home shows it only while something waits for the person.
