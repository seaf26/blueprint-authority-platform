# Purchasing, parts 1 to 3: suppliers and buying rules, request to buy, approval

## Requirement

A contractor's site asks for material against a signed BOQ line, someone in the same company approves the need and the
quantity, and the people who buy keep a private supplier list and buying rules. Owner decisions 23 Dec 2026 (accepted as
suggested):

1. Each company sets how much the Buyer may order alone. Until it does, the Director approves every order.
2. Three suppliers are asked above that limit, or fewer with a written reason.
3. Suppliers have no sign-in.
4. One person may hold two jobs, but nobody approves their own request.
5. (Bills, part 8.)
6. Site people see quantities and dates, never prices.

Asking for prices and comparing them are parts 4 and 5: see `prices.md`. Orders, deliveries and bills are parts 6 to 8.

## Name on screen

The owner chose **Request to buy** / **طلب شراء** on 30 Dec 2026, so it is not mixed up with Stock's "Ask for material" /
طلب مادة. Its number is PR-001. A **price request** (طلب أسعار, RFQ-001) goes to suppliers, and a **purchase order**
(أمر شراء, PO-001) is what the company buys. Routes, tables, events and fields keep the technical name
`material-request`.

## Privacy

- Everything belongs to one contractor company. The owner company, the consultant and other companies get 404.
- Nothing is written to `site_audits` or any other table the project activity log reads. Purchasing keeps its own
  `purchasing_events`.
- Nothing is sent to the AI helpers, the team chat, project search or project exports.
- Answers for site people carry no supplier, limit, price or library cost. The library item picker shows codes, names,
  units and material names only.
- **Library costs (owner decisions 23 Dec 2026).** A contractor's Site Managers, Site Engineers and Document Controllers
  read the "Work items & rates" library without its costs: the API answers `canSeeCosts: false`, every `cost` null and
  `parts` empty. Price build-ups answer 403 `COSTS_HIDDEN` and leave their menu. This holds after the job ends. Someone who also edits
  the library (company administrator, director, contracts manager, estimator) or is a Buyer still sees costs. Everyone
  else in the company, and owner and consultant companies, see what they saw before.
- The new Buyer role gets one narrow permission, `purchasing.read`, not `contract.read`. A Buyer is therefore not in the
  contract team chat (which other companies read) and does not open payment claims.

## Who does what

| Job | Role id | Does |
| --- | --- | --- |
| Director | `contractor-director` | sets the rules, edits suppliers, links BOQ lines, approves what goes to the Director |
| Buyer (new) | `contractor-buyer` (contract) | edits suppliers, links BOQ lines, reads requests |
| Site Manager | `contractor-site-manager` | writes and approves requests, links BOQ lines |
| Site Engineer | `contractor-site-engineer` | writes requests |

## Acceptance criteria

### Part 1. Suppliers and buying rules, `/dashboard/company/purchasing`

- Opens for a Director or Buyer of a contractor company; anyone else gets 404. The menu link follows the same roles.
- A supplier has a name (unique in the company), what it sells, contact, phone, email, usual days to pay (0 to 365), tax
  registration number, notes, and on/off. It is switched off, never deleted, so later orders can still point to it.
- The app never fills in or checks a tax rate. The tax registration number is stored as typed.
- Rules: the Buyer's own limit in whole piastres (empty means the Director approves every order) and how many suppliers
  to ask above it (1 to 10, starts at 3). Only a Director changes them. The rules are stored now and used from part 4.
- Every save is version-checked (409 `VERSION_CONFLICT`); a name in use is 409 `DUPLICATE_NAME`.

### Part 2. Request to buy, `/dashboard/site/material-requests` and a button on the Site page

- Written by a Site Engineer or Site Manager of the awarded company on an active contract with Site open.
- One signed BOQ line, the date needed, the place, an optional note, and 1 to 20 materials (material, size or detail,
  unit, quantity above 0 with up to 3 decimals). Numbered PR-001 upward per contract.
- **What the line needs.** A Director, Buyer or Site Manager links a BOQ line to one item of the company's own "Work
  items & rates" library. Need of a material = signed BOQ quantity × quantity per unit × (1 + waste %). If the two units
  are written differently the person must confirm they are the same unit. Without a link, or if the BOQ line has no signed
  quantity, only what was asked before is shown.
- **Asked before** = the same material and unit on the same BOQ line in requests sent earlier that are waiting or
  approved. Sent-back and cancelled requests do not count.
- **Above the need** = asked before + this request > need, or a material that the linked item does not list. It needs a
  written reason (422 `REASON_REQUIRED`).
- **No signal.** The Site page keeps the BOQ lines and materials on the phone and saves the request in the phone outbox
  (spec 347). The phone's id makes a resend safe: the same id with the same content answers with the saved request; with
  other content it is 409. The arrival time is official; the phone's time is shown beside it. If the request turns out
  to be above the need only when it arrives, it is accepted without a reason and the Director sees that none was written.

### Part 3. Approval inside the company

- One approval, for need and quantity only. No money.
- To the **Site Manager** when a Site Engineer wrote it and it is within the need, or the need is not known.
- To the **Director** when it is above the need, or a Site Manager wrote it.
- Nobody approves their own request, whatever jobs they hold (403 `OWN_REQUEST`).
- Approval works the need out again. If the request is now above it, a Site Manager's approval is refused with 409
  `NEEDS_DIRECTOR` and the request moves to the Director.
- "Send back" needs a reason. The writer changes it and sends it again; the number stays, the round goes up.
- The writer may cancel until it is approved. A Site Manager or Director may cancel an approved one with a reason.
- A request that nobody can approve says which job is missing and who can give it.
- The app warns, and does not block, when no Material Submittal for the BOQ code has been approved by the consultant.
- The bell tells the person who must approve, the writer when it is decided, and the Buyer when it is approved. It
  carries only the PR number and the project name.

## Tables (new, no triggers)

`purchasing_suppliers`, `purchasing_rules`, `purchasing_boq_links`, `purchasing_material_requests`,
`purchasing_material_request_lines`, `purchasing_events`.

## Not included

Prices, orders, deliveries, bills, stock, printing, and any change to who may read the rate library (still an open owner
question).
