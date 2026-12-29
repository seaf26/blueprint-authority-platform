# Spec 373 — HR part 3: daily-paid workers, counting days

Owner request 2026-12-29 ("build every task that can start now"), from the approved HR design. Needs specs 368 (people)
and 371 (attendance), and HR switched on. **Wages are not paid here.** Paying, signed weekly sheets, advances, overtime,
deductions, tax and insurance wait for a labour-law adviser and an accountant. No legal rule or rate is assumed.

## Owner decisions used here

1. A worker is added once: name, trade, phone and ID number. No ID photo. Workers have no sign-in and do not count in
   the price plan.
2. The Site Engineer ticks who came; the Site Manager approves the day. **Whoever ticked cannot approve.**
3. The app adds up days by day and by week, and warns when one person is ticked at two sites on one day.
4. A subcontractor's workers are counted only: no names, no rate, no amount.
5. The daily report receives the headcount by trade only: no names and no wages.
6. The Contractor Director approves a day rate for each trade; it can start from the company's Rate library.
7. Daily wages are seen by the Site Manager, the HR Officer and the Contractor Director. The Site Engineer sees names
   and days. (The Accountant joins when that role is live.)
8. ID numbers are opened by the HR Officer only, and every opening is recorded. No location is recorded.

## How it works

- **The list of a site.** Workers belong to the company and are put on the list of one or more sites. A site engineer,
  the Site Manager or HR adds one. The company's own list is searched by name first, so a person who moves to another
  site is not added twice. The same ID number is refused; the same name asks to be sure.
- **Ticking.** One tick per worker, site and day; a day counts as one. Subcontractors: company, trade, number of people.
- **Approving.** The Site Manager sees exactly the version approved; anything ticked in between makes the approval ask
  again. The manager can send the day back with a note; the engineer corrects it, or says that it is right. After approval only HR can reopen it, with a reason, and it needs
  approval again. Everything that happened stays in the history.
- **Two sites on one day.** Never blocked. The engineer sees the warning on the sheet, the approver must confirm having
  seen it, and the bell tells the managers and HR. The other site is named only to someone who works there, and to HR.
- **Week.** Saturday to Friday. Days per worker and per trade, approved and waiting apart. For people who may see wages:
  the amount at the approved rates, marked "not paid here". A worker at two sites on a day has one day in "All sites".
- **Rates.** One rate per trade for the whole company, from a date. HR or a Site Manager may suggest one; the Director
  approves, or sets it directly. Nothing is overwritten. The amount of a day uses the rate in force on that day.
- **Daily report.** When the day is approved, the report form offers its total and trades, own workers and
  subcontractors' together. It fills empty boxes by itself and never replaces what the engineer typed.

## Defaults chosen (owner may change)

- Contractor companies only.
- A phone or an ID number can be missing when a worker is added in the morning; the Site Manager and HR see "missing".
- The HR Officer may also approve a day, so a Site Manager who is away, or who is also the ticking engineer, does not
  block it. The rule about the person who ticked applies to HR too.
- No half days in this version.
- Ticking reaches back 31 days, never forward.
- Fourteen trades in both languages to start with; the Site Manager, HR and the Director can add others.
- An unapproved day is mentioned in the Site Manager's bell from the next day, for 14 days, one line per site.

## Without signal

As in spec 371: the page must have been opened with signal. A saved sheet waits on the phone with identifiers, ticks and
numbers, **never names, phones, ID numbers or rates**. Access and "is the day still open" are checked on arrival. Sending
the same sheet twice changes nothing. Adding a worker needs a signal, so an ID number is never kept on the phone.

## Who sees what (own company only; any other company, the project owner included, gets 404)

| Person | Sees | Does |
| --- | --- | --- |
| Site Engineer | own sites: names, trades, days | ticks, counts, adds a worker |
| Site Manager | own sites: the same, phone, day rates and amounts | approves, sends back, edits, suggests a rate |
| HR Officer | every site, the same, and ID numbers | the same, reopens a day |
| Contractor Director | own projects: names, days, rates and amounts | approves rates |
| Company administrator, colleagues | nothing | nothing |

Nothing is written to the project activity log, team chat, exports, AI helpers or the daily email.

## Data (no triggers)

`company_worker_trades`, `company_workers` (phone and ID number encrypted; a keyed fingerprint of the ID number finds
doubles), `company_worker_sites`, `company_worker_subcontractors`, `company_worker_days`, `company_worker_ticks`,
`company_worker_counts`, `company_worker_rates`, `company_worker_history` (append-only; never a phone or an ID number).

**Place left for payment:** a later part reads approved days (`state = approved`) and approved rates, and should freeze
the amount on its own weekly pay sheet. Nothing here says that something is owed or paid.

## API (contracts/openapi/company-workers.yaml), under `/api/v1/company/workers`

- `GET /`, `POST /trades`, `POST /subcontractors`, `GET|POST /rates`, `POST /rates/{rateId}/commands:decide`
- `GET|PUT /{workerId}`, `POST /{workerId}/commands:show-number`
- `POST /places/{placeId}/workers`, `…/commands:find`, `…/workers/{workerId}/commands:list|unlist`
- `GET /places/{placeId}/days/{day}`, `PUT …/ticks`, `POST …/commands:approve|send-back|reopen`, `GET …/headcount`
- `GET /places/{placeId|all}/weeks/{day}`

## Screens (English and Arabic)

Company menu → Daily workers: Day, Week and Day rates. Home shows it only while something is left to do.
