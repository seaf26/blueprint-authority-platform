# 366 Stock: stores, receiving and giving out

Owner, 23 Dec 2026: accepted all design suggestions, then "Start building" for parts 1 to 3.
Design page: Stock (private artifact). Parts 4 to 7 (returns and moves, counting and waste, low stock, planned against
used) are not in this spec.

## Rules
- A contractor company's stores are its own. The owner company, the consultant and other contractors never see a store,
  a balance or a supplier here: every id answers 404 to them. Nothing is written to the project activity log.
- No prices anywhere. Quantities only.
- A balance is never typed. It changes only by a movement: opening count, delivery, giving out, or a correction that
  reverses one of these. Movements are only added, never changed or deleted (kept in code: the live database refuses
  triggers).

## Who
| Person | May |
| --- | --- |
| Company administrator | open and change stores, keep the material list, see every store |
| `contractor-storekeeper` on the whole company (new role) | keep the main store, every site store and the material list (owner rule of 19 Dec 2026: a whole-company role covers every contract) |
| `contractor-storekeeper` on a contract (new role) | keep that site store and the material list |
| Contractor Site Engineer, Site Manager on the contract | ask for material, confirm it arrived, send the inspection request |
| Site Manager on the contract | also: planned quantities, take back a confirmed hand-over, told when more than planned is asked |
| Contractor Director on the contract | see that store and the main store, set planned quantities |

The company administrator gives the Storekeeper role on the existing Roles page. `stock.store.keep` is the only
permission it carries, so a Storekeeper cannot open the contract and its prices.

Owner answer 23 Dec 2026: a Storekeeper does not see the company's unit prices either. "Work items & rates", price
build-ups and the output check answer 404 to a person whose only role is Storekeeper, and the menu leaves them out. A
person who also holds another role (a Site Engineer who keeps the store), or is the company administrator, sees them
because of that. The store page takes only material quantities from the library, never a price.

## Part 1: stores and materials
- One main store for the company; one site store for each active contract the company was awarded.
- A material has an Arabic and/or English name (unique in the company in each language) and one unit. The unit is fixed
  once the material has a movement. Switched off, never deleted.
- Opening count: the Storekeeper counts each material once, on day one. It can be corrected until the first delivery or
  hand-over, and again when the balance went below zero.

## Part 2: receiving
- On the note, counted on the truck, refused with a reason. Into the store = counted - refused. Shortage = note - counted.
- Photo of the delivery note (JPEG, PNG, WebP or PDF, 10 MB). Kept with the delivery, not in the project's files.
- "Needs the consultant's inspection" (site stores): stays on hold. The Site Engineer sends the existing form MDI, filled
  in from the delivery with the supplier left empty. When the consultant answered, the Storekeeper puts it into the store,
  or it closes as refused.
- Straight to the work: received and given out to a BOQ item in one step.
- A mistake is taken back with a reason (a reversing movement), unless the material has already left the store.

## Part 3: giving out
- Site store to a BOQ item of the signed contract, with an optional work area.
- Asked -> handed over (balance goes down) -> confirmed, or "not received" with a reason. The Storekeeper may also hand
  over without a request.
- The person who handed over never confirms. When the same person asked and handed over (a keeper who is also the Site Engineer), only the Site Manager confirms.
- More than planned: a reason is needed, the Site Manager is told in the bell, the work is not stopped. The planned
  quantity is set for each BOQ item and material; the page suggests one from the company's rate library when the item
  code, material name and unit match. No planned quantity, no warning.
- No signal: deliveries, requests, hand-overs and confirmations wait on the phone (spec 347 outbox). The phone makes the
  record's id, so a resend never files twice. A hand-over saved with no signal may take the balance below zero: both
  records stay and the material asks for a count.

## Not covered
- The Stock page opens only with signal, then keeps working when signal drops. The owner decided on 9 Dec 2026 that a
  phone keeps only the Site page for opening with no signal; changing that is their decision.
