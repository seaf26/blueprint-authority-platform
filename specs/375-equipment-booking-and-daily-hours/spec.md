# Spec 375 — Equipment: booking for projects, and daily hours, fuel and operator (parts 3 and 4)

Owner request 2026-12-23 ("Start 3 and 4"), from the approved Equipment design. Follows spec 367. Breakdowns, planned
maintenance and cost (parts 5 to 7) are not part of this spec.

## Owner decisions used here (2026-12-23)

1. The Equipment Manager approves and sends; the Contractor Director covers while nobody holds the role.
2. An expired "must have" paper stops a machine from being booked or sent, with no exception.
3. Site Manager and Site Engineer see hours, days and litres, never a price or a cost. This spec holds no money.
4. Idle hours are recorded and shown; nothing is charged.
5. The owner company and the consultant see what they see today (name, number, place). Hours, fuel, operator and bookings
   stay inside the contractor's company, and are never in the project activity log, chat, AI helpers or exports.

## Part 3: booking and sending

`asked` → `approved` → `sent` → `arrived` → `returned`; or `refused` (with a reason) or `cancelled`.

| Step | Who |
| --- | --- |
| Ask for a machine, dates and what for | Site Manager of the contract |
| Book directly for a project | whoever looks after the list |
| Approve and choose the machine, refuse with a reason, change the dates, send | whoever looks after the list |
| Confirm arrival: photo and hour meter | Site Manager or Site Engineer of the contract |
| Record the return: photo and hour meter | the same, or whoever looks after the list |
| Cancel | asked or approved: the Site Manager or whoever looks after the list; sent: only the latter |

- Everyone in the contractor company reads the bookings, as they read the machine list.
- Two bookings of one machine never share a day. A machine that has not come back keeps its days until it does.
- A machine cannot be approved or sent when a "must have" paper has ended, when it is stopped, or off the list. It cannot
  be sent while it is still out on another booking.
- A paper or a rent that ends during the booking is a warning, not a stop.
- Nobody types the place: arrival moves the machine to the project and marks it working; the return moves it to the
  company yard, marks it free and ends the sharing of its papers. By hand the place can only be set for a machine that
  has never been sent through a booking. A machine with an open booking cannot be taken off the list.
- The return's hour meter cannot be lower than the arrival's. A machine without a meter says so.
- Bell: a new request to whoever looks after the list; approved, refused and sent to the Site Manager; sent also to the
  Site Engineer; a machine kept past its last day to both sides.

## Part 4: daily hours, fuel and operator

- Inside the daily report form, for the machines on that site: hours worked, hours idle, litres, operator and a note.
  Filled in by the report's author (Site Engineer); others, the Site Manager included, do not see the boxes (`canRecord`). Works with no signal and is sent with the report.
- Issuing the report locks it. A correction of the report saves a new sheet; the old figures stay, with the reason.
  A correction that carries no machine sheet leaves the earlier one in force.
- One machine may be in two reports of one day (two engineers). The form shows what is already recorded, and a day above
  24 hours is flagged.
- Fuel check: litres per hour worked against the machine's own average of its last 30 recorded days. From 5 such days on,
  a figure 25% or more above it is pointed out. It never stops the report.
- The operator is typed, with suggestions from the machine's operator licences and, when HR is on, the company's people.
- Hours are read by whoever looks after the list, the Contractor Director and the company administrator (all sites), and
  by the Site Manager and Site Engineer (their own contracts).

## Data (no triggers; live MySQL refuses them)

- `equipment_bookings`: company, contract, machine (null until chosen), what was asked for, dates, purpose, state, reason,
  who and when for each step, record version.
- `equipment_moves`: one arrival and one return per booking; photo, hour meter, note, who and when.
- `equipment_day_sheets` (one per daily report) and `equipment_day_entries` (one per machine in it).

## API (contracts/openapi/equipment.yaml)

- `GET|POST /api/v1/company/equipment-bookings`
- `POST /api/v1/company/equipment-bookings/{bookingId}/commands:{approve,refuse,change-dates,send,cancel,arrive,return}`
- `GET /api/v1/company/equipment-moves/{moveId}/photo`
- `GET /api/v1/company/equipment-hours?month=YYYY-MM`
- `GET /api/v1/contracts/{contractId}/site/machines?date=YYYY-MM-DD`
- `GET|PUT /api/v1/contracts/{contractId}/site/daily-reports/{dailyReportId}/machine-hours`

## Screens (English and Arabic)

- Company menu → Equipment, three tabs: Machines, Bookings (requests, four-week calendar), Hours (by month).
- Site menu → Machines, for the Site Manager and Site Engineer: ask, confirm arrival, record a return.
- Daily report form → Machines on this day.
