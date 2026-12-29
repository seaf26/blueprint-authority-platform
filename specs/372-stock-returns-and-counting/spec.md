# 372 Stock: returns and moves, counting and waste

Owner, 29 Dec 2026: build Stock parts 4 and 5 on a practice copy. Design page: Stock (private artifact), parts 4 and 5,
with the owner's decisions of 23 Dec 2026. Builds on spec 366: the same stores, materials, movements and roles.

## Rules kept from spec 366
- Private to the contractor's own company: everybody else gets 404. Nothing goes to the project activity log.
- Quantities only. No price and no money value: that waits for the accountant's four questions.
- A balance changes only by an added movement. A mistake is put right by a second record; nothing is erased. Kept in
  code, no database triggers.

## Who
| Step | Person |
| --- | --- |
| Take leftovers back, send, count what arrived, count the store, record broken in the store | Storekeeper of that store |
| Record broken at the work | Storekeeper, Contractor Site Engineer or Contractor Site Manager |
| Settle a difference on the road | Contractor Site Manager of the receiving site (of the sending site when it goes to the main store) |
| Approve a count or waste, site store | Contractor Site Manager; above the company's limit the Contractor Director too |
| Approve a count or waste, main store | Contractor Director |
| Set the limit | Company administrator |

Nobody approves or settles their own record. When the Site Manager made the record, the Contractor Director approves it
instead.

## The limit
- One percentage for the company. A loss or difference larger than that share of what the app expected also needs the
  Contractor Director. It is a percentage because quantities have different units and stock has no money value yet.
- Not set yet: the Contractor Director approves every loss and difference.
- Broken in the store: the last 30 days of the same material in the same store are added together, so a large loss
  cannot be written as many small ones. Broken at the work: everything recorded for that BOQ item and material.

## Part 4: returns and moves
- Return: from a BOQ item to its site store, only material good to use again. The balance goes up and the quantity given
  to that BOQ item goes down, also against the plan. Never more than is still at the work: given - returned - broken.
- A hand-over whose material was already returned or recorded as broken cannot be undone before that record is.
- Move: any two open stores of the company. The quantity leaves the sending store at once and is "on the road", in no
  balance, until the receiving Storekeeper counts it. What arrived enters that store.
- A difference waits for the Site Manager, who picks one of three with a reason: lost on the road; the sending store
  counted wrong; the receiving store counted wrong. The last two add one movement to that store. More arrived than was
  sent can only be a counting mistake. Lost above the limit also waits for the Contractor Director.
- The sender can undo a move while it is still on the road.

## Part 5: counting and waste
- A count covers one or many materials. The Storekeeper starts it; until it is sent the server gives them no balance of
  that store. Then the app compares, and any difference needs their reason before it goes for approval.
- The comparison takes off waste that still waits for approval, so nothing is taken off twice. It marks a material that
  moved while it was being counted, and lists held materials that were left out.
- No difference: the count closes by itself. Approved: the difference is added as one movement for each material.
  Otherwise the approver asks for a new count, with a reason. One open count for each store.
- A material that went below zero is now put right by a count like any other, with approval. The first count of spec
  366 is only for a material that has not moved yet; before, a material received first could still be counted alone.
- Waste needs a reason and a photo. Broken in the store comes off the balance once approved. Broken at the work left the
  store earlier, so it only explains the BOQ item's use and moves nothing. The approver may refuse it with a reason; an
  approved record can be undone with a reason.

## No signal
Returns, sending, arriving, waste and the count sheet wait on the phone (spec 347 outbox) under the id the phone made.
Settling, approving and starting a count need a connection.

## Not covered
Returns to a supplier, low-stock warnings and planned against used (parts 6 and 7), any money value.
