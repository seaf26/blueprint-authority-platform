# 380 Stock: low-stock warnings

Owner, 30 Dec 2026: "start Stock parts 6 and 7". This is part 6 of the approved Stock design page. Builds on specs 366
and 372: the same stores, materials, movements and roles. Built and tried on a practice copy first.

## Rules kept
- Private to the contractor's own company: everybody else gets 404. Nothing goes to the project activity log.
- Quantities only. No price and no money value.
- No database triggers.

## Who
| Step | Person |
| --- | --- |
| Set or remove the lowest level; write or close a use-by date | Storekeeper of that store |
| Read the warnings | Everybody who may open the store |
| Get the bell notice | Storekeeper of the store and, for a site store, the Contractor Site Manager |
| Ask another store for material | Storekeeper or Contractor Site Manager of the store that needs it |
| Send it, or say no with a reason | Storekeeper of the store that was asked |

## Lowest level
- One quantity for each material in each store. Low means the balance is below it, not equal to it.
- The app keeps the moment the balance went below the level, so the notice never starts twice for the same dip.
- The person who is counting a store blind gets no warning about it, on the page or in the bell, because that would tell
  them the balance (spec 372).

## Days left
- Balance divided by the use of one day. Use is what a site store gave out to the work in the last 14 days, less what
  came back, divided by 14 calendar days. For the main store it is what was sent to other stores.
- Material that went from the truck straight to the work never lay in the store, so it is left out.
- No figure is shown, and the page says why, when the material came to the store less than 14 days ago, or was given out
  on fewer than 3 different days in those 14.

## Other stores first
- For a low material the page lists the company's other open stores that hold it, the main store first, with the
  quantity. Only the two people who may ask see these. A store whose balance is hidden from them shows no quantity.
- Asking makes a request. It moves nothing. The asked Storekeeper sends it with the move of spec 372, which then closes
  the request, or says no with a reason that goes back to the person who asked. The asker can cancel while it is open.
- One open request for each material between two stores. The suggested quantity brings the store back to its lowest level
  plus 14 days of use when the use is known, never more than the other store holds. It can be changed.

## Use-by dates
- Optional. Written when a delivery or a move is counted in, or later on a material that is already there.
- Warned 30 days before the date and after it. The app does not guess how much of that delivery is left: the warning
  stays until the Storekeeper says none is left, or the balance reaches zero.
- A date on a delivery that is on hold, refused or undone does not count.

## Bell
- One notice for each store and person on a working day, from 08:00 to 17:00, Sunday to Thursday, project time (Cairo for the
  main store). It says how many materials need attention. Something that starts after 17:00 waits for the next working
  morning. Read once, it stays quiet until the next working day.
- Requests between stores use the ordinary "waiting for you" notices.

## Not covered
- A link from a warning to Purchasing's "Request to buy" (spec 364) is on the design page but is left out, with no button.
  Purchasing was not live when this was built. It is a later step.
- Planned against used (part 7, spec 381). Any money value.
