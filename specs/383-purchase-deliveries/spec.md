# Purchasing, part 7: delivery on site

## Requirement

The person at the gate counts or weighs what arrived on a purchase order and photographs the delivery note. Never the
person who ordered it. Missing material stays open on the order and the Buyer is told. Extra material cannot be accepted
until the order is changed. The consultant inspects on the form the app already has. Refused material goes back and is
not counted. Site stores are live (spec 366): one delivery is typed once and counted once, and Stock itself is unchanged.

## Who does what, `/dashboard/site/deliveries`

| Job | Does |
| --- | --- |
| Storekeeper of the site's store | receives into the store, or straight to the work |
| Site Engineer | receives when the site has no store; with a store, only what goes straight to the work. Asks for the inspection |
| Site Manager | asks for the inspection, undoes a delivery written wrongly |
| Director, Buyer | read, and see the same quantities on the order |

Everyone else, the owner and the consultant included, gets 404. **This page and its API answer carry no price, total, VAT,
payment days or limit for anybody.** Receivers see the supplier's name, which is on the truck's own paper.

## Acceptance criteria

- **Receive.** Only on an order that was sent and is not closed or cancelled. For each material that came: the quantity on
  the note, the counted quantity, the refused quantity with a reason. A person who chose the offer, or made, changed or
  sent the order, cannot receive it (403 `OWN_ORDER`), whatever jobs they hold.
- **Counted less than the note** is shown as missing and stays open on the order.
- **More than is still open** cannot be accepted (422 `MORE_THAN_ORDERED`): refuse the extra or ask the Buyer to change
  the order. The same note number twice on one order is refused (409 `SAME_NOTE`).
- **One typing.** When the Storekeeper picks the store's material, saving also makes the Stock receipt, through Stock's own
  receive step. The app proposes the material picked last time for the same name and unit; different units need a
  confirmation. If a delivery was already typed on the Stock page, the Storekeeper attaches it to the order instead.
- **Straight to the work** (concrete never enters a store): recorded on the order only.
- **Photo of the delivery note**, one per delivery, by the person who received it. The page says when it is missing.
- **Inspection.** Material marked for inspection waits. A Site Engineer or Site Manager makes the draft of the existing form
  "Material Delivery Inspection", with the supplier left empty and no order number. Accepted counts; refused does not and
  opens again on the order. For a store delivery the Storekeeper then puts it in the store on the Stock page, as today.
- **Undo** needs a reason. A store delivery is undone by Stock's own step, so both stay equal; one undone on the Stock page
  opens again on the order by itself.
- **No signal.** The delivery waits on the phone with its photo and is sent once. The arrival time is official.
- An order cannot be cancelled once something arrived (409 `HAS_DELIVERIES`) and no material can be ordered below what
  arrived (422 `BELOW_ARRIVED`). **Close** stops the rest.
- Bell, without prices: the people who will receive (an order was sent), the Buyer (arrived, something missing or refused,
  refused by the consultant), the Site Engineer (an inspection must be asked for).

## Tables (new, no triggers)

`purchasing_deliveries`, `purchasing_delivery_lines`.

## Not included

Bills and payment (part 8), deliveries to the company's main store, "Ask Purchasing to buy" from a store (spec 380).
