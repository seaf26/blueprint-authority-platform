export const TENDER_EN: Record<string, string> = {
  "work-items-boq": `
# Work items and BOQ sheets

## Who does this

The people allowed to build bills of quantities, usually the owner's procurement manager. Contractors keep their own library for pricing.

## The work-items library

Open **Company**, then **Work items & rates**. Items are arranged in three levels: category, subcategory with its CSI code, and item. Each item has a description in Arabic and English and a unit. Each company has its own library and no other company sees it. A starter set of common Egyptian items is included, without prices.

## Search

Type a word in the search box, in Arabic or English. The search covers the whole library.

## Add many items with Excel

1. Press **Download Excel**.
2. Add rows at the bottom: code, both descriptions, unit and the subcategory's CSI code.
3. Press **Upload Excel**.
4. Check what will be added. A problem is shown with its row number.
5. Press **Save import**.

## Start a BOQ sheet

1. In the side menu open **Tender**, then **BOQ sheets**.
2. Start a new sheet and type its title.

## Fill the sheet

- Import an Excel file, or copy rows in Excel and paste them into any cell.
- Add a section from a category of your library, tick the items and type the quantities.
- Type a new line by hand, and save it to the library if you will use it again.

## Line types

| Type | Use it for | What bidders do |
| Normal item | Normal work with a quantity. | Type a rate; the amount is calculated. |
| Provisional sum | An allowance fixed by the owner, such as contingency. | The amount is already set. |
| Rate only | Work with no quantity yet, such as a labour hour. | Type a rate only. |

## Save for tenders

Press **Save as a BOQ file for tenders**. The file can then be chosen in the tender form.

> A real sheet, not a PDF, lets the system total every bid and compare them line by line. A PDF bill can still be attached, but then the committee types the totals at the opening.

## Company rates and build-ups

A contractor adds its own rates on top of the items, and builds a price from labour, material, plant and overheads. The total updates as you type. These stay private to the company and can be printed.
`,

  "publish-tender": `
# Publishing a tender

## Who does this

The owner's procurement manager.

![The tender pages of the owner](/help/owner-procurement-en.jpg)

## Before you start

- Every design discipline is frozen.
- The bill of quantities is saved.
- Conditions, specifications and, if used, the penalties schedule are ready as PDF files.

## Create the tender

1. Open **Tender**, then **Tenders**, and press **New tender**.
2. Fill in the steps of the form.
3. Review and press **Publish Tender package**.

## Dates

| Date | What it closes |
| Prequalification closing | Registration and documents. |
| Bid deadline | Sending bids. |
| Opening time | The committee may open the sealed bids from this time. |

The deadline can be extended later from the tender page.

## Who can see the tender

- **Public**: any contractor on the platform can register.
- **Invite-only**: only the companies you tick can see it.
- **Invite by email**: for a company not yet on the platform. Type its name, email and a short message. The system creates its account and emails a temporary password.

More companies can be invited until prequalification closes.

## Documents and conditions

1. Choose the saved bill of quantities.
2. Upload the conditions and specifications.
3. Tick technical alternatives if you want bidders to offer them.
4. Write the conditions and any proposed penalty in the **Tender and proposed penalty terms** box.
5. Tick bid bond only if you require one.

## After publishing

The tender page shows the **Next step** box: what the tender is waiting for, with one button. The key dates are at the side. Tabs hold Companies, Questions and addenda, and Bids and award. In Companies an invited company shows as not registered until it registers.

## Prequalification questions

After publishing, add them on the tender's prequalification questions page.

## Questions from bidders

Questions arrive in a live chat on the tender. A bidder can attach the question to a document. Each bidder sees only its own questions. The person responsible answers in the same chat and the answer arrives at once.

## Addenda

1. Open Questions and addenda.
2. Issue the addendum. It needs a question marked as a scope change and the new document version already uploaded to the project documents.
3. Bidders must acknowledge it.

Use an addendum whenever an answer changes the documents, so every bidder gets the same information. Alternatives sent before an addendum must be sent again.

## Evaluation set-up

1. Choose the technical and financial weights.
2. Add the technical criteria with their weights and scale.
3. Choose the technical evaluators.
4. Choose the opening committee: a chair and members.
5. If alternatives are accepted, set the minimum number of assessments and who decides.
6. Issue the set-up.

> Once issued, the set-up cannot be edited. A change needs the amendment setting and a published addendum.
`,

  prequalification: `
# Prequalification

Prequalification decides which companies may bid.

## Who does this

| Step | Who |
| Register | Contractor director or company administrator |
| Upload documents | The contractor |
| Review | Owner technical evaluator |

## Register

1. Open **Tenders**, then Browse tenders.
2. Open the tender and press **Register interest**.
3. Answer the questions.

The person who registers gets the Contracts manager role on the tender.

## Upload the documents

1. Open My tenders, then the prequalification requirements.
2. For each document press **Upload file** and choose it.
3. Type its "valid until" date.
4. When all show as ready, press the button that sends the documents for review.

Typical documents are the commercial register, project history, staffing, equipment, financial statements and a solvency letter. A bidder never sees whether another company registered.

## Review by the owner

1. Open the review from the tender's Next step box.
2. Read the answers and documents. With AI on, a summary of the answers is available.
3. Record pass or fail with your reason.

The summary is help only. The evaluator reads the documents and decides.

## After passing

The bidder can open the issued documents, ask questions, and price the bid. The company administrator gives the estimator the **Estimator** role on this tender; without it the estimator cannot price or send.
`,

  bidding: `
# Pricing and sending a bid

## Who does this

The contractor's estimator prices, seals and submits the bid.

## Before you start

- Your company passed prequalification.
- You have the Estimator role on the tender.
- You read and acknowledged every addendum.

## Read the documents

Open **Tenders**, then My Tenders, and press Issued documents. Ask questions there before the deadline.

## Technical proposal

Open the bid page and upload the technical file, including the method, programme and key staff.

## Price on screen

1. Under Price the bill of quantities type a rate on every line.
2. Arabic and English digits both work.
3. Amounts, section totals and the total add up as you type and are saved.

## Price with Excel

1. Press **Download as Excel**.
2. Fill in the rates.
3. Press **Upload priced Excel**.
4. Check the list of what the system read and any doubts, for example an amount that is not quantity times rate. The rate is used.
5. Accept when the prices are right.

## Seal and submit

1. Press **Seal the priced bill of quantities** and confirm the total.
2. Press **Submit**.
3. Keep the receipt.

> Nobody can open the bid before the opening session, not even the owner's chief executive.

## Technical alternatives

If the tender accepts them, after sending the bid:

1. Open Technical alternatives.
2. Type a title and the technical reason.
3. Create the draft, attach the technical file and submit.

An alternative carries no price and does not change your base bid. Its cost, if the owner wants it, is agreed outside the sealed bid.

## Revising and limits

A bid revised after an addendum takes an uploaded financial file. Pricing on screen covers the first bid.

## If something goes wrong

| What you see | What to do |
| No pricing section | Ask your administrator for the Estimator role on this tender. |
| Submit is not available | Seal the priced bill, upload the technical file and acknowledge addenda. |
| The deadline passed | A bid cannot be sent after the deadline. |
`,

  "opening-award": `
# Opening and award

## Who does this

| Step | Who |
| Open the bids | Committee chair and members |
| Score | Technical evaluators |
| Recommend | Committee chair |
| Award | Owner chief executive |
| Accept | Winning contractor's director |

## Before you start

The bid deadline and the opening time have passed, and the evaluation set-up is issued.

## The opening session

1. Open **Tenders**, then Tender openings, then the session.
2. Each committee member records attendance from their own account.
3. When the required members are present the chair opens the bids.
4. Fill the totals from the priced bills of quantities and check them.
5. Record the minutes.

Where an amount in a bid is wrong, the rate wins.

## Compare the prices

Press **Show every line** for one row per BOQ line with each bidder's rate and amount, section subtotals and grand totals.

| Colour | Meaning |
| Green | Lowest rate in the row. |
| Amber | Far above or below the middle rate. |

Points to check lists doubts. The comparison can be downloaded as Excel. Every look is logged.

## Technical scoring

1. Open Technical bid review and a bid.
2. Read the proposal and CVs.
3. For each criterion type a score and a short reason.
4. Press **Save assessment**.

The opening session shows the average of the evaluators' latest scores.

## Assess alternatives

1. A reviewer asks for committee review of the alternative.
2. Each assessor records compliant or not, with a reason.
3. After the required number of assessments, the named authority records admissible or not.

This changes neither the price comparison nor the award.

## AI price review

When switched on, the chair, procurement manager and chief executive can ask for a written review of the prices after opening. It shows the lowest bid, the gap, points to check, a suggested bid and findings per line. It can be wrong, decides nothing and is not in the award report.

## Recommendation

1. The chair chooses the recommended bid, writes the reason and sends it.
2. Members agree, or disagree with a note.

## Award

1. The chief executive reads the comparison and the recommendation.
2. Chooses the winner and writes the reason.
3. If the choice is not the recommended bid, also writes why. This is printed on the award report.
4. Presses **Award and issue the Letter of Award**.
5. Prints the Award report if needed.

## Accepting the letter

The winning company's director opens the letter from Home and accepts or declines. Declining asks for a reason. The other bidders see that the tender is closed.

> The director role must be held on the tender itself or for the whole company, otherwise the letter does not appear.
`,
};
