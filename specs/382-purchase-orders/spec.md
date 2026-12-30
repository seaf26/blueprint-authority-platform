# Purchasing, part 6: purchase order

## Requirement

The chosen offer becomes the order, so nothing is typed twice. Once sent it is locked. A change makes a new version, and
a higher total goes back to a Director. The Buyer sends the order by email or prints it on the company's letterhead.
Follows spec 364 (parts 1 to 5); its privacy rules apply here too: one contractor company only, 404 for everyone else, its
own history in `purchasing_events`, nothing in the project activity log, team chat, AI helpers, search or exports.

## Who does what

A Director or Buyer of the contractor on the contract reads and works on orders. Only a Director approves a change, and
never their own. Site people and storekeepers never open this page (404); they see quantities and dates only (spec 383).

## Acceptance criteria, `/dashboard/site/purchase-orders`

- **Make the order.** A chosen offer without a live order is listed as "ready to order". One press copies its supplier,
  materials, quantities, prices, delivery cost, arrival date, days to pay and address. Numbered PO-001 upward per company.
  Its total was already chosen or approved in part 5, so it is ready to send. The same press sent twice makes one order.
- **Before sending** the Buyer may add a note or change the terms on the same version.
- **Change.** Quantities, prices, delivery cost, date, days to pay, address, note. After sending, a change is always a new
  version and needs a written reason; the version the supplier has stays in force until the new one is sent. A material can
  go down to zero, never below what has already arrived.
- **A total above the last approved total** waits for a Director (403 `OWN_CHANGE` for the person who made it). The same or
  a lower total does not. Totals are compared before tax. "Send back" needs a reason. A change not sent yet can be dropped.
- **Send.** By email to the supplier's address in the company's list (English and Arabic, letterhead, answers go to the
  sender), or "printed and given". Both lock the version. An email can be sent again once a day, or at once if it failed.
- **Cancel** needs a reason and is possible until something has arrived. **Close** needs a reason and stops the rest of an
  order that has partly arrived. A supplier who got the order by email gets an email about either.
- While an order is live its price request cannot be cancelled (409 `HAS_ORDER`). A cancelled order frees the offer again.
- The bell tells the Directors that a change waits, and the person who made it the answer. Order number only, no amounts.

## VAT

The app never supplies, suggests or checks a rate. The Director types two of the company's own rates in the buying rules:
materials and delivery. Both start empty; 0 means "no VAT". Until the rates an order needs are set it shows the total
before tax and "VAT: rate not set yet". The rates are frozen on a version when it is sent. Each is applied to its own sum
and rounded to the piastre. **To confirm with an accountant before a real company uses it**: the rates, exempt materials
(one rate covers all materials of an order), and rounding.

## Tables (new, no triggers)

`purchasing_orders`, `purchasing_order_versions`, `purchasing_order_lines`; two empty columns on `purchasing_rules`.

## Not included

Tax held back from suppliers, supplier bills (part 8), advance payments, other currencies, one order from several price
requests, a PDF attachment (the app has no PDF maker; the printed page saves as PDF).
