# Spec 378: Overtime (HR part 5)

Requested 30 December 2026: the owner was asked "Should the HR chat carry on with those two once Leave is built?" and
answered "Yes, carry on" (build and test; commit and release need their own yes). Design: "HR in eight parts", part 5,
agreed 23 December 2026. Builds on spec 368 (people), 371 (attendance) and 377 (leave: who a person's manager is).

Hours only. No pay is worked out here; payroll is part 7. No rate, no limit and no definition of night comes from the
app: they start empty, the HR Officer enters them and a director confirms them.

## Owner decisions used here

1. Overtime is agreed before the work, with a reason. On site the Site Manager agrees; in the office, the person's own
   manager.
2. The app compares the agreed hours with the attendance times. Extra hours wait to be accepted, or refused with a reason.
3. The HR Officer checks the monthly total.
4. Rates for day, night, rest days and holidays, and the most hours allowed, are settings of the company.
5. Nobody approves their own request. Nothing is ever readable by another company.

## How it works

- **Rules.** The HR Officer enters: whether night hours are counted apart, and from when to when; the pay of one
  overtime hour as a percentage of a normal hour, for day, night, rest day and holiday (each may stay empty until payroll
  needs it); the most hours in a day, a month and a year (at least one); from how many minutes extra time is put to the
  manager; and the month they start. A director confirms or refuses; whoever entered them cannot confirm. A change is a
  new entry, the confirmed one counts until then, and nothing is overwritten. Before the first confirmation nobody can
  ask for or arrange overtime.
- **Asking.** The person asks for a day, a kind (before the working day, after it, on a rest day, on a holiday), from and
  to, and a reason. Or the manager arranges it for one or more of their people; that is agreed at once. An end that is
  not after the start is on the next day.
- **Agreeing.** The manager may change the hours. Time agreed after the work began is marked "accepted after the work".
- **Comparing.** From the attendance mark of that day: the time worked inside the agreed hours counts. Time beyond them
  (after the end for "after", before the start for "before", both on a day off) is extra. Extra shorter than the
  company's minutes is left out. A mark without a leaving time counts nothing until the time is added. When attendance is
  corrected later, the figures follow, and an answered extra waits again if its length changed.
- **Extra hours.** The manager accepts them, or refuses with a reason. Work with no agreement at all is asked for
  afterwards, up to 31 days back.
- **The most hours.** Agreed and waiting time together may not pass a limit when it is agreed before the work. Work that
  was already done can be accepted above a limit after a clear warning, and stays marked, so real hours are not hidden.
- **The month.** When the month is over and nothing waits, the HR Officer checks each person's total. The figures are
  kept as they were. If something changes afterwards the person is shown as "changed since the check". HR can open a
  month again with a reason, and can send one item back to the manager with a reason.

## Who answers

The first of these that exists, never the person themselves: on a project, its Site Manager (consultant: Resident
Engineer); the manager HR chose for the person (the choice made in Leave); a director. If nobody is left, HR must choose
a manager first. The month of the only HR Officer is checked by a director, as for leave.

## Who sees what (own company only; anyone else, the project owner included, gets 404)

| Person | Sees | Does |
| --- | --- | --- |
| The person | their own overtime, reasons, answers and month | asks, takes back before the start |
| Manager | overtime of the people they answer for, with that day's attendance times | arranges, agrees, refuses, answers extra time, calls off before the start |
| HR Officer | everything, the rules included | enters rules, checks months, sends back |
| Director | everything, the rules included | confirms rules; answers where they are the manager |
| Colleagues | nothing | nothing |

Rates are read by the HR Officer and the directors only. Reasons are encrypted. The project Activity Log, AI helpers,
chat, search and exports get nothing.

## Defaults chosen (owner may change)

- The app does not know a company's normal working hours (sites differ), so the request says whether the time is before
  or after the working day, on a rest day or on a holiday.
- Late work nobody asked about is not listed by the app; the person asks for it afterwards.
- On site the Site Manager comes before a manager chosen by HR. For leave it is the other way round.
- One entry of each kind per person per day. No overtime on a day of approved leave.
- Minutes are shown as they are, without rounding.
- A total can be checked only after the month has ended.
- Overtime belongs to the day and month in which it starts.

## Still open, for the labour-law adviser

1. What is the pay for an overtime hour by day, by night, on a rest day and on a holiday? Is there another rate for a
   night hour on a rest day or a holiday?
2. From when to when is night?
3. What are the most overtime hours in a day, a month and a year? Is there a limit on the whole time at work in a day?
4. Must the person agree in writing, and may they refuse?
5. Does someone who worked on a rest day or a holiday get another day off, and does that replace the extra pay?
6. Are breaks taken off overtime? May short times be rounded, and how?
7. Which people do these rules not apply to, such as managers, guards or drivers?
8. Must overtime above the limit that was really worked be paid?

## Known limit

Closing an attendance day asks for a mark for everybody at the place. After work on a Friday by a few people, the others
have to be marked too, or the day stays open. Overtime does not need the day to be closed.

## API (all under `/api/v1/company/overtime`)

`GET /`, `GET rules`, `POST rules`, `POST rules/versions/{versionId}/commands:decide`, `POST requests`,
`GET requests/{requestId}`, `POST requests/{requestId}/commands:agree|refuse|withdraw|call-off|answer-extra|send-back`,
`GET months/{month}`, `GET months/{month}/people/{personId}`, `POST months/{month}/people/{personId}/commands:check|reopen`.
