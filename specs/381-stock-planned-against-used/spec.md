# 381 Stock: planned against used

Owner, 30 Dec 2026: "start Stock parts 6 and 7". This is part 7 of the approved Stock design page. Builds on specs 366,
372 and 380, and is a release of its own after 380. Built and tried on a practice copy first.

## Rules kept
- Private to the contractor's own company: everybody else gets 404. Nothing goes to the project activity log.
- Quantities only. No price, cost or money value on any of these pages, also not from the rate library.
- No database triggers.

## Who
| Step | Person |
| --- | --- |
| Link a BOQ item to the rate library | Estimator or Contractor Contracts Manager of the company |
| Read planned against used | Contractor Site Manager and Contractor Director of the contract |
| Ask why more was used | The same two |
| Answer | Contractor Site Engineer of the contract |

The Estimator and the Contracts Manager hold their roles on tenders, so anybody who holds one of the two roles in the
company now may link, the same people who edit the rate library. They see the links, not what the store gave out.

## Link
- One BOQ item of the contract, one library item with the same unit. The material parts of the library item are matched
  to the company's store materials by name and unit; the person can choose another material, or say that one is not kept
  in a store.
- When the library and the store count a material in different units (kg and bag), the person says how many library
  units one store unit holds, and the copied quantity is in the store's unit. The app never guesses this number.
- The code, the name, the unit, and for each material the quantity for one unit and the waste % are copied and kept
  with the contract, with who linked it and when. A later change in the library changes nothing here.
- The link can be made again, which copies the library's figures of that day.

## Figures for each BOQ item
- Built: the quantity done in the issued daily reports, on work lines that name this BOQ item in the same unit. Of a
  corrected report only the newest version counts.
- Accepted by the consultant: the quantity the consultant accepted on inspection. It is shown beside "built" and is
  not used in the plan.
- Planned so far: built x quantity for one unit x (1 + waste %).
- Used: what left the store for this item, less what came back. Material that is at the work and not built in yet is
  part of it, and the page says so.
- Difference: used less planned. When it is above zero, waste recorded at the work is shown first and the rest is
  "not explained yet".
- With no built quantity there is no plan and no difference; the page says that no daily report names this item yet.

## Asking for more than the plan
- For a linked item the plan is the whole BOQ quantity x quantity for one unit x (1 + waste %). It replaces a plan that
  was typed by hand for the same material. Items that are not linked keep the typed plan of spec 366.
- As before: more than the plan warns, needs a reason and tells the Site Manager. It never stops the work.

## Daily report
- A line of the work table may name its BOQ item. It is optional; older reports, saved drafts and the phone form stay
  valid without it. The BOQ item is part of the shared contract, so the consultant may see it.

## Question to the Site Engineer
- One open question for each BOQ item and material. The Site Engineers get it in "waiting for you" and the bell; the
  answer goes back to the person who asked and stays beside the figures.
