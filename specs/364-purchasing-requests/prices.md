# Purchasing, parts 4 and 5: asking suppliers for prices, comparing them and choosing

Owner go-ahead 23 Dec 2026 ("Start 4 and 5"). Same privacy rules as `spec.md`. The purchase order (part 6) is not here.

## Who

Directors and Buyers of the awarded contractor company, on an active contract with Site open. Everyone else gets 404:
other companies, and the company's own site people. Site people keep seeing dates only (see "What site sees").

Both jobs may ask, type prices and choose. Only a Director approves money, and never a choice they made themselves.

## Part 4. Price request, `/dashboard/site/price-requests`

- Made from one **approved** material request: all its materials, or some of them, because one supplier may sell the
  steel and another the cement. A material is in one live price request at a time (409 `ALREADY_ASKED`).
- Numbered RFQ-001 upward **per company**, because one supplier may hear from several of its projects.
- Has the last day to answer (today or later), where to deliver, an optional message, and 1 to 10 suppliers in use.
- One press sends each supplier with an email address its own email: company letterhead, materials, quantities, the date
  needed, where to deliver, the last day to answer. In English and Arabic. Answers go to the sender's own email address,
  which the page shows before sending.
- A supplier never sees another supplier, the budget, the planned cost, the contract value or the BOQ line.
- A supplier without an email is on the list too, and the page says so. The same list prints on the letterhead.
- If an email cannot be sent, the page says so beside that supplier.
- **Reminder**: to suppliers who have not answered, at most one email a day to each, with the last day kept or moved.
- More suppliers can be added while prices are being asked for.
- **Typing a price**: per material the price of one unit before tax, plus the delivery cost, the arrival date, and
  optionally until when the price holds, days to pay and a note. Or "will not offer". The supplier's own offer (PDF or
  photo, up to 10 MB) can be attached and replaced; the older file is kept in the history.
- The app never adds, removes or guesses a tax.

### Files

Kept in the private evidence store with the company as scope and **no contract scope**, so no contract-wide reader can
reach them. Opened only through this page's own address, which checks the person again.

## Part 5. Comparing and choosing

- Total of an offer = each quantity × unit price, rounded to the piastre, plus delivery. An offer that leaves a material
  without a price is incomplete: shown, never counted as the lowest, and it cannot be chosen.
- The lowest is marked, never chosen by the app. The page warns when an offer arrives after the date needed, when its
  price has run out, and when some suppliers have not answered.
- A written reason is needed when the chosen offer is not the lowest (422 `NOT_LOWEST_REASON`), and when fewer suppliers
  were asked than the company's rule and the total is above the Buyer's limit (422 `FEW_SUPPLIERS_REASON`).
- **Limit.** Compared with this total plus what was already chosen for the same material request, so one request cut in
  pieces does not slip under it. No limit set means everything is above it.
- Within the limit the choice is final. Above it, a Director approves or sends it back with a note; a sent-back one is
  open for prices again. Nobody approves their own choice (403 `OWN_CHOICE`). If no other Director holds the job, the
  page says so.
- **Planned cost** comes from the library item linked to the BOQ line: quantity × that material's unit cost. Shown only
  when every material in the price request is listed there.
- Cancel needs a reason, and the materials can then be asked for again. The app does not write to the suppliers about it.

## What site sees

On the material request, beside each material: prices are being asked for, or a supplier is chosen and when it arrives.
No supplier name, price or limit. An approved material request with a live price request cannot be cancelled until the
price request is (409 `HAS_PRICE_REQUEST`).

## Bell

A Director: a choice waits for approval. The person who chose: approved, or sent back. Only the RFQ number and project.

## Tables (new, no triggers)

`purchasing_price_requests`, `purchasing_price_request_lines`, `purchasing_price_asks` (one supplier on one request, with
its answer), `purchasing_offer_prices`.

## Not included

Purchase order, tax, supplier sign-in, deliveries, bills.
