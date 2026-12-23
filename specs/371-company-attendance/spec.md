# Spec 371 — HR part 2: attendance on site and in the office

Owner request 2026-12-23 ("Start part 2"), from the approved HR design. Needs spec 368 (people). Daily-paid workers,
leave, overtime and pay are later parts: nothing here adds up hours or money.

## Owner decisions used here (2026-12-23)

1. The phone never records location. No location field exists, and the browser is never asked for it.
2. A person whose safety paper has ended can be marked present; the Site Manager is warned.
3. No other company sees anything, the project owner included. Never in the project activity log, team chat, exports,
   AI helpers or the daily email.
4. Any company that switched HR on can use it.

## How it works

- **Places.** A person whose record names a project is marked at that project; a person with no project belongs to the
  office. One mark per person per day.
- **On site.** A site engineer of the company takes the roll call: present, absent or on leave, with the time in and,
  later, the time out. The Site Manager (for a consultant, the Resident Engineer) can do the same and closes the day.
- **In the office.** A person with a sign-in presses "I am in" and "I am leaving". The time is the server's, so this
  needs a connection. The HR Officer can mark anyone, and closes the day.
- **Fingerprint machine.** The HR Officer opens the machine's file (Excel, CSV or text). It is read in the browser and
  never uploaded or kept; only number, day, first time and last time are sent. The first time a number is seen HR says
  who it is, and the app remembers. A time that a person already entered is never replaced, and closed days are skipped.
- **Closing.** Everyone on the list must be marked first. After closing only the HR Officer can change a mark, with a
  reason. The old values stay on record, and the person gets a bell line.
- **Absent.** When the day is closed the person is asked for the reason by the bell. The reason is encrypted and read
  by the HR Officer and the person only: it may be about health. The Site Manager sees "reason given".

## Defaults chosen (owner may change)

- The HR Officer can also mark and close any place, so a company with no site roles, or a Site Manager who is away,
  never blocks a day.
- Roll call reaches back 31 days. A time that has not come yet is refused (10 minutes allowed for a wrong clock).
- A time out earlier than the time in means after midnight, and is shown as "next day".
- Site engineers read a day only while it is open.
- Leave is one word, with no type and no reason; types and balances are part 4.
- An unclosed day is mentioned in the closer's bell from the next day, for 14 days, one line per place.

## Without signal

The page must have been opened with signal. After that a saved roll call waits on the phone and is sent when signal is
back. The phone keeps identifiers, marks and times, **never names**. Both times are kept: saved on the phone (by the
phone's clock, information only) and received by the server. Access and "is the day still open" are checked on arrival.
Sending the same marks twice changes nothing.

## Who sees what

| Person | Sees | Does |
| --- | --- | --- |
| HR Officer | every place and day, reasons, old values | marks, closes, corrects, reads the machine file |
| Site Manager / Resident Engineer | days of the own projects, own company's people only | marks, closes |
| Site engineer of the company | open days of the own projects | marks |
| The person | own days, who marked them, own reasons and corrections | presses in and out (office), gives a reason |
| Colleagues, administrator, director, other companies | nothing (404) | nothing |

## Data (no triggers)

- `company_attendance_days`: one row per company, place and day; open or closed.
- `company_attendance_marks`: one row per person and day.
- `company_attendance_history`: append-only; every mark, change and correction with the values before and after.
- `company_attendance_codes`: number on the fingerprint machine → person.

## API (contracts/openapi/company-attendance.yaml)

- `GET /api/v1/company/attendance`
- `GET /api/v1/company/attendance/places/{placeId}/days/{day}`, `PUT …/marks`, `POST …/commands:close`,
  `POST …/people/{personId}/commands:correct`
- `POST /api/v1/company/attendance/commands:press`
- `GET /api/v1/company/attendance/people/{personId}/months/{month}`
- `POST /api/v1/company/attendance/marks/{markId}/commands:give-reason`
- `GET /api/v1/company/attendance/codes`, `POST /api/v1/company/attendance/commands:import`
- `GET /api/v1/company/people/settings` also says whether the menu shows Attendance.

## Screens (English and Arabic)

- Company menu → Attendance: own day first (in and out), then the place and day with one card per person.
- A person's month, from the same page and from the person's record.
