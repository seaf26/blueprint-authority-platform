# Spec 376 — Equipment: breakdowns and planned maintenance (parts 5 and 6)

Owner request 2026-12-29 ("start Equipment parts 5 and 6"), from the approved Equipment design. Follows specs 367 and
375. Cost (part 7) is not part of this spec: nothing here holds a price or a cost.

## Owner decisions used here

1. The Equipment Manager decides; the Contractor Director (and the company administrator) covers while nobody holds the
   role. Below, "the manager" means whoever looks after the list by that rule (`EquipmentAccess::looksAfterList`).
2. Everything stays inside the contractor's company. The owner company, the consultant, the project activity log, team
   chat, AI helpers and exports never learn about a breakdown or a service. These tables are read only by this module.
3. A spare part is a written note. Stock and Purchasing are not used.

## Part 5: breakdowns

A machine on the list is **stopped exactly while it has one open breakdown**. There is no second "stopped" state: the
machine's status and its breakdown are written in the same transaction, under the machine's lock.

| Step | Who |
| --- | --- |
| Report that a machine has stopped: photo, voice note or words (at least one) | anyone in the contractor company with a role on the contract the machine is on; the manager for any machine |
| Choose what happens: repair, swap, or call the rental company; write a note and the part it waits for; correct when it stopped | the manager |
| Give a booking at risk to another machine | the manager |
| Mark as fixed, with a note and, if it was fixed earlier, that time | the manager |
| Read breakdowns, listen and look | everyone in the contractor company, as they read the machine list |

- "Call the rental company" is offered only for a rented machine.
- **By hand (part 1).** Setting a machine to "stopped" on its form opens a breakdown. Setting it back to working or free
  marks it fixed. Taking a stopped machine off the list ends the count ("left the list"). Machines already marked
  stopped when this goes live get an open breakdown, counted from their last change.
- **Booking (part 3).** A stopped machine cannot be booked, approved, sent, or placed on another project by hand until
  it is fixed. Arrival and return still work, and do not make it "working". Once fixed, it is "working" if it is on a
  project and "free" if it is not.
- **A second report** about a machine that is already stopped is added to the open breakdown. It is not refused, does
  not restart the count and does not ring the bell again.
- **Lost time** runs from "stopped at" to "fixed at" by the clock, nights included. A report counts from its arrival at
  the server (the official time, spec 347); the phone's own time is shown beside it and the manager may correct the
  start. The corrected time cannot be in the future or before the machine's previous breakdown ended.
- **Work at risk**: every approved, sent or arrived booking of the stopped machine that is not over and has not been
  given to another machine. Giving it away: a booking not sent yet simply changes machine; for one already sent or
  arrived, a new approved booking is made for the other machine from today, and the broken one stays out until the site
  returns it. The usual checks apply to the other machine (papers, stopped, clashes, service days).
- **Rented machines**: the page lists, month by month, every day the machine was stopped and for how many hours of that
  day, to check against the rental bill. Whether it was rented is kept as it was on the day it stopped.

### No signal

- The button is on the Site page, which opens with no signal, and on the site's Machines page. The list of machines on
  the site is kept on the phone. The report is one send; its id is made on the phone, so a resend is never filed twice.
- Access is checked when the report arrives. A machine that has left the site by then is refused and kept as a draft
  with the reason.
- **A late report never stops a fixed machine.** If the phone saved it before a breakdown of that machine ended, it is
  added to that breakdown and the machine keeps working.

### Bell (kind `equipment-breakdown`)

New report → the manager. What was decided, and fixed → the site team of the contract and whoever reported it. A booking
at risk on another contract → that contract's Site Manager. Each is told once per breakdown and step; a person's own step
is not news to them. Closed breakdowns leave the bell after 14 days.

## Part 6: planned maintenance

- A **plan** per machine: every so many hours, every so many months, or both (whichever comes first), and when it was
  last serviced, with the hour meter if known.
- Only the manager writes plans, meter readings and services. Everyone in the contractor company reads them.

### Which count wins

1. The last service is the newest of the recorded services and the date typed in the plan.
2. **The hour meter wins.** Hours since the service = the newest hour meter reading − the meter at the service, plus the
   hours worked in the daily reports of the days *after* that reading. Hours of the reading's own day are taken as
   already on the meter, so no hour is counted twice.
3. Readings come from arrivals, returns, services and a reading the manager types. The newest by date counts.
4. Without a meter at the service, the daily reports alone are counted, from the day after the service.
5. If the newest reading is *lower* than at the service (a new meter, or a mistake), the meter is not used: the daily
   reports are counted and the page says so.
6. Only issued reports count, each once, at its newest correction (`EquipmentDayHours`). Hours worked count; idle hours
   do not.
7. The page always shows which count was used and, when both exist, the other one.

By date, the service is due the plan's number of months after the last one.

`soon`: 50 hours or less left (a fifth of the interval when that is less), or 14 days or less. `due`: nothing left.

### Service days

- The manager picks a day, or a run of days up to 30. It takes its place in the booking calendar. It cannot share a day
  with a booking or another service, and a booking cannot be made, approved, moved or sent over it. Both sides take the
  machine's lock, so two people cannot do both at once.
- The app suggests a day: the last free Friday before the service is expected to fall due, or the first free day.
- Afterwards the manager records what was done: date, who did it, work, parts (a note), hour meter and up to 6 photos.
  This restarts the count. Work done without a planned day can be recorded too, also while the machine is booked. A record
  can be corrected; the page shows that it was.
- **Rented machine**: the rental company does the service. The app counts and reminds, but takes no service day. The
  manager records when the rental company has done it.

### Bell (kind `equipment-service`)

Service soon, service due, and a service day that passed with nothing recorded → the manager. A planned day → the Site
Manager of the contract the machine is on. Each once per machine, last service and step: hours that move after a
corrected report do not ring again.

## Data (no triggers; live MySQL refuses them)

- `equipment_breakdowns`: company, machine, contract it was on, rented and from whom, stopped at, state (`open`, `fixed`,
  `off-list`), choice, part note, who and when, record version. `open_machine_id` is unique: one open breakdown each.
- `equipment_breakdown_steps`: each report, decision, replacement, time change and end. The id of a report comes from the
  phone.
- `equipment_service_plans` (one per machine), `equipment_services` (`planned`, `done`, `cancelled`) and
  `equipment_meter_readings`.
- `equipment_care_files`: photos and voice notes of a step or a service, in the private file store.
- `equipment_bookings.replaces_booking_id`: the booking whose work this one took over.

## Choices made without asking, for the owner to confirm

1. A service day cannot be inside a booking, as asked. A machine booked for three months can then only have its work
   *recorded*, not *planned*, unless the booking's dates are changed.
2. Lost time counts nights and days off.
3. Idle hours do not count towards a service.
4. Services are typed by the manager; a mechanic has no account.
5. Warnings go to the bell only, not to the 08:00 email.
