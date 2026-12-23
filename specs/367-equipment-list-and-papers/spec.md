# Spec 367 — Equipment: machine list and papers with expiry warnings (parts 1 and 2)

Owner request 2026-12-23 ("Start building"), from the approved Equipment design. Parts 3 to 7 (booking, daily log,
maintenance, fuel, cost) are not part of this spec.

## Owner decisions used here (2026-12-23)

1. A new role, Equipment Manager (`contractor-equipment-manager`), looks after the list. When nobody holds it, the
   Contractor Director does.
2. An expired "must have" paper stops the machine from being booked or sent, with no exception.
3. The Resident Engineer sees a safety paper only after the contractor presses Share. Rent, cost and rental company stay
   hidden.
4. Site people see no prices. This spec holds no money at all.
5. The app never guesses which papers the law requires: the company marks its own "must have" papers.

## Defaults chosen (owner may change)

- The role is given for the whole company, not per contract, because machines move between projects.
- When nobody holds the role, the company administrator may also change the list, so a new company can start.
- A paper is valid through its "valid until" day and blocks from the next day, by the date in Egypt.
- Every paper needs a photo or PDF (up to 10 MB). A renewal is a new file; the old one is kept as history.
- Insurance cannot be shared with the Resident Engineer, because it can show the machine's value or the rental company.
  Sharing is per paper and per project, and stops when the machine leaves that project. A renewed paper is shared again
  by the contractor.
- Until deliveries exist (part 3), the place is chosen by hand: the company yard, or one of the company's contracts.
- Machines are never deleted, only taken off the list; they can be put back.

## Who sees what

| Person | Sees | Changes |
| --- | --- | --- |
| Equipment Manager | all the company's machines and papers | yes |
| Contractor Director, company administrator | the same | only while nobody is Equipment Manager |
| Anyone else in the contractor company | the same, read only | no |
| Resident Engineer of the contract | machine name, code and shared papers, on that contract only | no |
| Owner company, other consultants, other contractors | nothing (404) | no |

Nothing here is written to the project activity log, which the owner company reads.

## Warnings

- To: the Equipment Manager; when nobody holds the role, the people who cover it.
- When: 30 days before a paper ends, 7 days before, and on the last day. The Site Manager of the contract the machine is
  on is told on the last day.
- Bell: one line per paper, worked out from the records, unread again at each step. It goes 30 days after the paper ends,
  or at once when the paper is renewed or removed, or the machine is taken off the list.
- Email: at 08:00 Egypt time, only to people who turned the daily email on, and only on a day with something new. A paper
  added when it is already near its end is new the next morning. Counts
  and titles only, English and Arabic together. Each person and day is claimed once.

## Data

- `equipment_machines`: company, code (unique in the company), name, owned or rented, rented from, rent end date,
  contract (null = company yard), place note, status (working, stopped, free), on the list or not, record version.
- `equipment_papers`: one row per file. `series_id` joins a paper and its renewals; `state` is current, replaced or removed.
- `equipment_warning_emails`: one row per person and day.
- No triggers (live MySQL refuses them).

## API (contracts/openapi/equipment.yaml)

- `GET|POST /api/v1/company/equipment`, `PUT /api/v1/company/equipment/{machineId}`
- `POST /api/v1/company/equipment/{machineId}/papers` (add, or renew with `replaces_paper_id`)
- `PUT /api/v1/company/equipment-papers/{paperId}`, `POST …/commands:remove`, `POST …/commands:share`, `GET …/content`
- `GET /api/v1/contracts/{contractId}/shared-equipment-papers` and `GET …/{paperId}/content` (Resident Engineer)

Each machine answers with `blocked` and the papers that block it, ready for booking in part 3.

## Screens (English and Arabic)

- Company menu → Equipment: cards, a count strip, filters, add and change forms, papers under each machine.
- Site menu → Machine papers, shown to the Resident Engineer of the contract.
