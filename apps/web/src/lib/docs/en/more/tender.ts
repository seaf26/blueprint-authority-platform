export const MORE_TENDER_EN: Record<string, string> = {
  "work-items-boq": `
## The library page in detail

Open **Company**, then **Work items & rates**. The left side is a tree of categories and subcategories with the number of items in each. The right side lists the items of what you picked. **All items** shows everything. **Not grouped** holds older items that have no subcategory yet.

Each item or group is marked **Starter** (it came with the system) or **Added by your company**. Something that is **Switched off** is hidden until you tick **Show switched-off**.

### Who can change it

Everyone in your company can read the library, with one exception: a person whose only job is storekeeper does not see it, because storekeepers do not see the company's prices. Changes are open to:

- the company administrator
- the contractor director, contracts manager and estimator
- the owner's procurement manager and project manager
- the consultant project director

Everyone else sees the list without the editing buttons, plus **Download Excel**.

### Search

The box says **Search code, name or CSI code**. It looks at the code, the descriptions and short names in both languages, and the CSI code. Matching categories open on their own.

## Categories and subcategories

1. Press **Add category**, or open a category and press **Add subcategory**.
2. Type **Name in Arabic**, **Name in English**, or both. At least one is needed.
3. Add **CSI code (optional)**, for example 03 30 00, and **Notes (optional)**.
4. Press **Save**.

- **Rename** changes the names of a group.
- **Switch off** hides a group. It is refused while it still has items that are switched on. Move those items first.
- **Switch on** brings it back.
- Two groups with the same name in one list are refused.

## The item form

Press **New item**, or the pencil beside an item.

| Field | Required | Notes |
| Code | Yes | Up to 40 characters: English letters, numbers and the signs . _ / - with no spaces. No two items may share a code. |
| Subcategory | No | Leave as Not grouped if you are not sure. |
| Description, Arabic and English | At least one | Up to 300 characters each. |
| Short names | No | For long descriptions. |
| Unit | Yes | Up to 20 characters, for example m3. |
| Usual quantity | No | Offered when you add the item to a bill. |
| Discipline | No | Structural, Architectural, Mechanical, Electrical, Plumbing, Civil, Landscape or General. |
| Crew and output per day | No | Used by the output check. |
| Notes | No | Up to 2,000 characters. |

### Price of one unit

For a single price, type it in **Unit price**. To build it up, press **Add a line** and fill one line for each material, labour or equipment.

- **Type**: Material, Labour or Equipment.
- **Name** and **Unit** are required on every line.
- **Quantity per unit** must be above zero.
- **Waste %** is from 0 to 100.
- **Unit cost** cannot be negative.
- An item holds up to 30 lines.

The **Direct cost per unit** is the sum, over all lines, of quantity, plus its waste, times unit cost.

> Worked example. One cubic metre of concrete: cement 7 bags at 200, waste 0, gives 1,400. Sand 0.5 m3 at 300, waste 10, gives 165. Labour 1 day share at 135 gives 135. The direct cost is 1,700.

The trash icon deletes an item after you confirm. Price build-up lines that used it then show it as missing.

## Moving several items

1. Tick the items.
2. The bar shows how many are selected.
3. Choose a subcategory under **Move to**, then press the move button. **Clear selection** cancels.

## Adding and updating with Excel

**Download Excel** gives a workbook with these columns: code, Arabic description, English description, unit, usual quantity, Arabic and English category, Arabic and English subcategory, CSI code, notes, and a hidden key column.

- A row whose key or code already exists **updates** that item.
- A row with a new code **adds** an item.
- Leave the hidden key column alone.
- Empty rows are skipped.

**Upload Excel** opens **Import check**. Every row is checked before anything is saved, and one bad row stops the whole file. When all rows are fine, press **Save import**.

### Why a file or row is refused

| Problem | What to do |
| The file is not .xlsx | Save it in Excel as an .xlsx workbook. |
| No Code column or no Description column | Keep the headings in one of the first 10 rows. |
| No item rows | Add at least one item. |
| More than 2,000 rows | Split the file. |
| Code has other characters | Use English letters, numbers and . _ / - only. |
| Code used twice, or belongs to another item | Change one of the codes. |
| No description or no unit | Fill them in. |
| CSI code in the wrong shape | Write it like 03 30 00. |
| Subcategory not found, unclear or switched off | Write the category and subcategory names as in the library. |

## BOQ sheets in detail

Only the owner's procurement manager can build BOQ sheets for a project. Open the project's **Tender** stage, then **BOQ sheets**.

A new sheet has a **Sheet title** (up to 200 characters) and a **Currency**: EGP, USD, EUR, SAR or AED. It saves itself a moment after you stop typing.

| Message | Meaning |
| Saving… | Wait a moment. |
| Saved | Your changes are kept. |
| Not saved — check your connection. | Do not close the page until it saves. |
| Someone else changed this sheet. | Reload, then carry on. |
| Something in the sheet is not allowed | For example a quantity with more than 3 decimals. |

### Typing like in Excel

Enter and the arrow keys move between cells. Enter on the last line adds a new line. Use **Add section** for a new part and **Renumber items** to redo the numbering. A sheet holds up to 60 sections and 3,000 lines.

### The three line types

The app calls the normal type **Normal item**. The other two are **Provisional sum** and **Rate only**.

- Normal item: brick walls 25 cm, 120 m3. The bidder types a rate per m3.
- Provisional sum: EGP 200,000 for unforeseen work. No bidder can change it.
- Rate only: one excavator hour. The rate is fixed for later use and is not added to the total.

Warnings such as **No description**, **No quantity**, **No amount** or a description repeated in a section are reminders only. Nothing is blocked.

### Importing and pasting

1. Press **Import Excel file…** and choose an .xlsx file. An old .xls file must first be saved as .xlsx.
2. Pick the sheet, the row that holds the headings, and the columns for number, description, unit and quantity.
3. Read **What we read**: how many lines and sections, which rows were left out and which quantities could not be read.
4. Choose to add at the end or replace the whole sheet.

A row with a name but no unit or quantity starts a new section. Pasting several cells from Excel opens the same kind of check.

### Lines from your library

You can add single items, or a whole section with its ticked items. A line you typed yourself can be kept with **Save to library**: choose the subcategory, code, description and unit.

## Saving, reusing and deleting

**Save as a BOQ file for tenders** puts the file in the project documents under the sheet's title. If you change the sheet later, press it again, so the file carries the latest version.

Deleting a sheet moves it to **Recently deleted**, where **Restore** brings it back. A tender that already uses its file is not affected.

## Price build-ups for contractors

The buttons **Price build-ups** and **Output check** appear for contractor companies only.

1. Open **Price build-ups** and press **New build-up**.
2. Type a **Title**. You may add a tender or BOQ reference, a currency of three letters, **Overhead %** and **Profit %** (each 0 to 100). Press **Create**.
3. Add lines, or use **Import BOQ (CSV)** with the columns item_code, description, unit and quantity. Rates in that file are ignored.
4. For each line pick a **Library item**, or type a direct rate. A typed rate is used only when no library item is linked.

Unit rate is direct cost times (1 plus overhead) times (1 plus profit). With direct cost 1,700, overhead 10% and profit 10%, the unit rate is 2,057. For 100 m3 the amount is 205,700.

A build-up holds up to 500 lines. Linked lines follow the library as it is today. Use **Print / save as PDF** or **Save as CSV**. Deleting a build-up cannot be undone.

### Help from AI

When AI is switched on, editors can press **Suggest rate items with AI**. It suggests a library item for a line. Choose **Accept** or **Ignore** line by line, or **Accept all**. The AI sees descriptions and units only, never your quantities or rates, and nothing is kept until you press **Save**. Check any note that the unit differs.

## Common questions

### Can the owner see my contractor rates?

No. A library and its build-ups are private to the company that owns them.

### I pressed Upload and nothing changed

Nothing is saved until **Save import**. If any row had a problem, the whole file was stopped.

### Someone changed this first

Reload the page and try your change again.

## A worked BOQ sheet

A procurement manager prepares a sheet titled Villa structure, in EGP, with two sections.

| No. | Description | Unit | Quantity | Type |
| 1.1 | Excavation for foundations | m3 | 500 | Normal item |
| 1.2 | Excavator, extra hours | hour | | Rate only |
| 2.1 | Reinforced concrete footings | m3 | 100 | Normal item |
| 2.2 | Unforeseen work, EGP 50,000 | | | Provisional sum |

1. Type the two section names with **Add section**.
2. Type or paste the lines, and set the type of the extra hours and the unforeseen work.
3. For the provisional sum, fill in the fixed amount.
4. Wait for **Saved**.
5. Press **Save as a BOQ file for tenders**.

The sheet is now ready to choose in the tender form under the bill of quantities.

## Choosing a sheet in the tender form

The form lists your sheets and marks the chosen one. An empty sheet cannot be used: add lines first. If a sheet changed since it was last used, choosing it makes a new version of its file. The tender keeps an exact copy of what was published, so later changes to the sheet do not alter the published bill.

## The output check

**Output check** is for contractors. It compares the daily reports of your site engineers with the crew output written in your library. To make it useful:

- give the library item a crew and an output per day
- in the daily report's work in progress, fill in the quantity done, the unit, the number of crews and the library item

You can read it by day or by library item. Only your company sees it.

### Should every item have a price?

No. Owners often keep descriptions and units only, so that a bill reads the same every time. Contractors add prices to use **Fill from my library** and price build-ups.
`,

  "publish-tender": `
## Before you open the form

Only the owner's procurement manager publishes. Publishing is refused until every design package is frozen: architectural, structural, mechanical-electrical-plumbing, low current and civil, as they apply to your project. The refusal lists each item to fix, with a link where one exists.

Open the project's **Tender** stage, then **Tenders**, and press **New tender**. The form has five steps: **Scope**, **Documents**, **Pre-qualification**, **Dates** and **Review & publish**. Use **Next** and **Back**.

The form shows **Draft kept on this device**. The draft lives in this browser only, so another computer will not have it. **Start again** clears it.

## Step 1: Scope

| Field | Required | Notes |
| Work field | Yes | The trade of the tender, from the company's active list. |
| Tender scope | Yes | Full project or One section. |
| Which part of the works? | With One section | Pick a part, or Other (type it), up to 128 characters. |
| Technical alternatives | No | Tick to let bidders offer another technical solution. |
| Who can see this tender? | Yes | Public or Invite-only. |

### Invite-only

- Tick the companies already on the platform. Up to 100 can be invited.
- For a company not on the platform, add its name (at least 2 characters) and email.
- You may write a message of up to 2,000 characters.
- A new email gets a new contractor account. The person must change the temporary password at first sign-in and complete the company details.
- An email that already belongs to a contractor company is invited without a new password.
- An email that belongs to someone who is not a contractor is refused. Use another email.

The email subject starts with Private tender invitation and carries the tender number. It is written in Arabic and English. Invited people find the tender under **Tenders**, then **Browse Tenders**.

> More companies can be invited until prequalification closes. An invitation cannot be taken back.

## Step 2: Documents

| Document | Required | How many |
| Bill of Quantities (BOQ) | Yes | One |
| Specifications | Yes | One or more |
| Tender conditions | Yes | One or more |
| Penalty-rules document | No | One |

For the BOQ you can build it in the app, choose one of your BOQ sheets, or upload a file. Choosing a sheet creates its file. Only a sheet built in the app lets bidders price on screen and lets the system compare line by line.

You can upload a new file or pick one **Already in Project Documents**. Accepted: PDF, Excel, CSV, Word, ZIP and pictures. Uploading a file with the same title adds a new version of that document. If your account may not add documents, ask the project's document controller.

## Step 3: Pre-qualification

- **Tender and proposed penalty terms**: required, one text box, up to 10,000 characters. Write here what you expect, such as classification, similar projects, duration, retention, guarantee, bid validity and penalty.
- **Require a bid bond**: optional. When ticked, the bid bond terms are required, up to 10,000 characters, and bidders must send a bid bond document.
- **Papers bidders must send**: commercial registration, project history, staff numbers, equipment, financial statements and a solvency letter.

For each paper you can tick **Must show a valid expiry date**, and press **Change accepted file types** to choose PDF, Photo (JPG/PNG), Word or Excel. PDF and photo are chosen from the start. Each paper needs at least one type.

Your own prequalification questions are not part of this form. You add them after publishing.

## Step 4: Dates

All times are in the project's time zone and must be in the future.

| Field | Required | Rule |
| Qualification submission deadline | Yes | The first date. |
| Resubmission rule | Yes | Not allowed (the starting choice), or after Fail until a deadline. |
| Resubmission deadline after a Fail decision | If allowed | After the qualification deadline. |
| Clarification deadline | No | Before the bid deadline. |
| Bid submission deadline | Yes | After qualification and resubmission. |
| Bid opening time | Yes | After the bid deadline. |

> If you leave the clarification deadline empty, bidders cannot send questions on this tender.

> Example. Qualification closes 1 March, resubmission 8 March, questions 15 March, bids 25 March at 12:00, opening 26 March at 11:00.

## Step 5: Review and publish

Check each group and press **Edit** to go back. Press **Publish Tender package**. If something is missing you see **Publication requirements are not ready** with the reasons. When it works you see **Tender published** and can press **Configure committee and opening**.

## Pre-qualification questions

On the published tender, open the pre-qualification questions page. Only the procurement manager can set them.

1. Press **Start from the suggested list**, or **Add a question**.
2. Write the question in English and in Arabic. Both are needed.
3. Choose the answer type: Text, Number, Yes / no, One choice (at least 2 choices) or Table (at least 1 column).
4. Mark it required if wanted, add a hint, and order with Move up and Move down.
5. Press **Save questions**.

Up to 40 questions. Once any contractor has submitted prequalification, the list is locked for everyone.

## The tender page afterwards

The **Next step** box says what is waiting, for example reviewing prequalification, answering questions, opening the bids or awarding. **Key dates** sit beside it. Company names stay hidden until the bids are opened.

## Questions and answers

Questions come from registered bidders and are answered by the consultant's Design Project Director. Each bidder sees only its own. The decision on each answer is one of:

- **Answer only**: the answer is recorded.
- **Out of scope**: a reason is required.
- **Scope change needed**: the question waits until you issue a numbered addendum.

## Issuing an addendum

Only the owner's procurement manager issues addenda. You need two things first: a question marked as a scope change, and a new version of the changed file in Project Documents.

1. Upload the new version of the BOQ, conditions or specifications in Project Documents.
2. Open the tender's addenda section.
3. Under **Issue a numbered addendum** choose the **Scope change**.
4. Tick the replacement files. If it replaces an earlier addendum, choose that one.
5. Press **Issue addendum**.

Bidders are notified and each company must acknowledge every addendum before it can send a bid. An issued addendum cannot be edited or withdrawn. To correct it, issue another one.

## Extending a deadline

Press **Extend the bid deadline…**, give a later date and a **Reason for extension** (required, up to 1,000 characters), then **Record extension**. It applies to all bidders, is kept in the history, and bidders are notified. A deadline can only move later.

**Extend the question deadline…** works the same way. The new time cannot be later than the bid deadline.

> If you extend the bid deadline past the opening time, set a new opening time in the committee setup.

## Evaluation set-up in detail

Only the procurement manager issues it. You reach it from the opening readiness page through **Configure technical evaluation**.

- At least 2 **Technical criteria**: English name, Arabic name (optional), a fixed key, weight from 0 to 100, minimum and maximum score, and whether a supporting document is required. The weights together must be above zero.
- At least one **Technical assessor** and one separate approval account.
- **Minimum technical score (pass mark, %)**: optional. A bid below it cannot be awarded. It cannot be changed once issued.
- For alternatives: the minimum number of assessments and the decision authority.
- **Allow criteria amendments only through a published addendum**: tick now if you may need it.

Press **Issue evaluation configuration**.

## Committee and schedule

On the opening readiness page choose the members, a chair who is among them, the **Minimum attendees** and the **Scheduled opening time**, after the bid deadline and in the future. Only people who already hold a committee role on this tender are listed. Press **Save committee and schedule**.

## Messages the form shows

| Message | What to do |
| Choose the trade. | Pick the work field. |
| Choose the section. | Pick or type the part of the works. |
| Add the BOQ. | Choose a sheet or upload a file. |
| Add at least one specifications file. | Upload or pick one. |
| Add at least one conditions file. | Upload or pick one. |
| Write the tender and penalty terms. | Fill in the text box. |
| Write the bid bond terms. | Fill them in, or untick the bid bond. |
| Fill in every required date. | Complete step 4. |
| Each paper needs at least one accepted file type. | Choose a type. |

A date message asks for this order: qualification, then resubmission if allowed, then bid deadline, then opening, with questions closing before the bid deadline, all in the future.

## What the tender waits for after publishing

| Next step | What it means |
| Review the prequalification answers | Companies are waiting for a pass or fail decision. |
| Answer the open questions | Questions have no answer yet. |
| Bids are coming in | Sealed bids are arriving. Nothing shows prices. |
| Open the bids with the committee | The deadline passed. |
| Confirm the opening minutes | Attendees still need to confirm. |
| Evaluate and award | The minutes are done. |
| Waiting for the contractor's answer | The Letter of Award is issued. |
| Award accepted | Start the contract. |
| The award was declined | Choose what to award next. |

## Common questions

### Can we edit the tender after publishing?

The published package is not edited like a draft. Changed documents go out in a numbered addendum, and later dates are set with the extension buttons.

### Can we remove an invited company?

No. You can only invite more, until prequalification closes.

### Can bidders see each other?

No. A bidder sees only its own registration, questions and bid. For the owner, company names stay hidden on the tender page until the bids are opened.
`,

  prequalification: `
## Finding and registering

Open **Tenders**, then **Browse Tenders**. You see public tenders and private tenders your company was invited to. Press **Register interest**. You then see **Your company is registered for this Tender.** and **Open my registration**.

- The contractor director or company administrator can register without being given a tender role first.
- The person who registers gets the Contracts manager role on that tender.
- A company registers once per tender.
- If you see that registration authority is not assigned to your account, ask your company administrator.

## Where you stand

**My Tenders** shows three stages for each tender: Registered, Prequalification and Bid.

| Label | Meaning |
| Documents not sent | Upload and send your papers. |
| Under review | The owner is checking them. |
| Passed | You may price and send a bid. |
| Not passed | Read the reviewer's note. |
| Documents need updating | The tender changed. Send updated papers. |

## The company documents

Open the prequalification requirements. Each row of **Company documents** is one required paper.

1. Press **Upload file**.
2. If the row asks for it, enter **Expiry date (required for this document)**.
3. The row shows ready. The progress line counts how many of the required papers are ready.
4. To change it before sending, press **Replace file**. The newest file is the one sent, unless you choose to send an earlier one.

Use the file types the row lists. A file can be up to 50 MB. A file whose expiry date has passed is not usable: upload a valid one.

### The usual papers

- Commercial registration
- Project references and experience
- Workforce capacity
- Equipment schedule
- Financial statements
- Solvency evidence
- Bid bond, only when the tender requires it

## The owner's questions

If the owner added questions, they appear under **Questions from the owner**. Type the answers and press **Save answers**. In a table, press **Add row**. The page lists the required questions still to answer. Unanswered questions do not stop you sending, but the evaluator sees them as unanswered.

Your answers are fixed while the submission is under review, and after you pass.

## Sending for review

The send button reads like Send 6 documents for review. It stays off until every required paper is ready.

| What you see | What to do |
| The submission was rejected | Check that every paper has an accepted, unexpired file and the deadline is open. |
| The Tender changed since you opened the page | Reload and read the latest requirements. |
| Your role cannot submit | Ask for the Contracts manager role on this tender. |
| The server could not be reached | Try again. |

> Send well before the deadline. A late submission is refused.

## A second attempt

You get two attempts at most. The second one is possible only when the tender allows resubmission, the first decision was Fail, and the resubmission deadline has not passed. **Earlier submissions** shows each attempt, its result and the reviewer's note.

## For the owner: reviewing

Only the owner's technical evaluator records the decision.

1. Open the review from the tender's **Next step** box.
2. Pick a submission in the queue. The submission shows which attempt it is, for example 1 of 2.
3. Open each paper and read the answers. There is no numeric score.
4. With AI on, **Summarise with AI** writes a short summary of the answers. It is only an aid.
5. Choose **Pass** or **Fail**. A reason is required for Fail and optional for Pass.
6. Press **Save decision**.

> A saved decision cannot be changed. If someone else already decided, you are told so.

The contractor is notified of the decision.

## After passing

- The contractor can read the issued documents and send questions.
- To price and send the bid, someone needs the **Estimator** role on this tender. The company administrator gives it under **Role access**.
- The director, company administrator and contracts manager of a registered company may also read the issued documents and ask questions, but only the estimator prices and sends.

## A worked example

Delta Build registers on 1 February. It has 6 required papers. It uploads 5, and the progress line shows 5 of 6 ready, so the send button stays off. It adds the solvency letter with an expiry date in December and sends. The evaluator fails it because the equipment list is incomplete. Resubmission is allowed until 8 March, so Delta Build replaces the file, sends attempt 2 and passes.

## Common questions

### Can we see who else registered?

No. You see only your own company.

### Can we withdraw a submission?

There is no withdraw button for a submission. Check your files before sending.

### Why can we not upload?

Your account may not have the right role on this tender, or the deadline has passed.

## Prepare your papers first

A short checklist before you press **Register interest**:

- every paper is current and readable
- you know the expiry date printed on each one
- each file is a type the tender accepts, and no larger than 50 MB
- the person uploading has the Contracts manager role on the tender
- you have read the owner's tender and penalty terms

Give each file a clear name, for example Commercial register 2026, so you can recognise it later.

## Messages when uploading

| Message means | What to do |
| Your role cannot upload for this tender | Ask your company administrator. |
| The file or category does not meet the requirements | Choose an accepted type for that row. |
| An expiry date is required | Type the date, then upload again. |
| The upload failed or the server was not reached | Check your connection and try again. |

## What the two sides see

| Item | Contractor | Owner |
| The required papers | Yes | Yes |
| Its own uploaded files | Yes | Yes, once sent |
| Other companies' files | No | The evaluator sees each submission |
| Pass or fail and the note | Yes, its own | Yes |

If answers change after the last submission, the evaluator is told, so read them again before deciding.

## Good practice for evaluators

1. Read the tender terms before the first submission, so every company is judged the same way.
2. Open every paper, not only the summary.
3. Check the expiry dates.
4. When you fail a company, say exactly which paper or fact was missing. The company can then correct it in a second attempt, if one is allowed.
5. Decide before the bid deadline, so passed companies have time to price.

## Questions about results

### How do we learn the result?

You are notified, and the status in **My Tenders** changes to Passed or Not passed. **Earlier submissions** shows the reviewer's note.

### Does passing mean we won?

No. Passing only lets you price and send a bid.

### What if we do not pass the second time?

Two attempts is the limit for this tender.
`,

  bidding: `
## The bid page

Open **Tenders**, then **My Tenders**, and open **Issued documents** for the tender. The page holds any addenda to acknowledge, **Submit your sealed bid**, the **Package files**, **Clarifications** and committee requests. Every preview or download of an issued file is recorded.

Only the estimator of a registered, prequalified company sees the bidding parts. Others see that the bid workspace is unavailable.

## Addenda first

For each issued addendum, read the replacement files and press **Acknowledge**. A bid cannot be sent while any addendum is unacknowledged. The message names the addendum numbers.

## Asking questions

Under **Clarifications** type your question and press **Send**, or use Ctrl and Enter. You can say which document it is about. Other bidders never see it. When the question time ends you see **Questions are closed**. If the owner set no question deadline, you are told the owner did not open questions.

## Committee requests

The evaluation committee may ask you to explain part of your bid. It appears under **Committee requests** with **Needs your reply** and, if set, a **Reply by** time. Write the reply and send it. It is saved in the tender record.

## The technical file

Under **Technical envelope** choose your file and press **Upload technical file**. Put the method, programme and other technical matter in it. You can preview the saved draft.

> Once uploaded, an envelope cannot be replaced before you submit. Check the file first. After submitting you can send a revision.

A file can be up to 50 MB.

## The proposed team

1. Press **Add named team member**.
2. Type the **Name** and **Proposed role**.
3. Choose the CV and press **Save member and CV**.

The team is optional in the form, but the technical evaluators read it. A saved member and CV cannot be edited.

## Pricing on screen

This appears when the tender's BOQ was built in the app, under **Price the bill of quantities**.

- Type a **Rate** on each normal line and each rate-only line, with up to 2 decimals.
- A provisional sum is fixed by the owner.
- A rate-only line is not added to the total.
- Rates save themselves privately for your company.
- The line under the total says how many lines still need a rate.

| Line | Quantity | Rate | Amount |
| Excavation, m3 | 500 | 120 | 60,000 |
| Concrete, m3 | 100 | 4,000 | 400,000 |
| Provisional sum | | | 50,000 |
| Total | | | 510,000 |

If you see that your prices were changed in another window, reload before carrying on.

## Fill from my library

Press **Fill from my library** to take prices from your company's items. Set **Overhead %** and **Profit %**. Only empty lines are filled, and you tick and check each proposal first. With AI on you may ask it about the lines with no match. Library prices have no currency, so check they are in the tender's currency.

## Pricing with Excel

1. Press **Download as Excel**.
2. Type the rates. Do not change the hidden line id column.
3. Press **Upload priced Excel**.
4. Read **Check what we read from your Excel**.
5. Press **These prices are right — use them**.

| Note in the check | What happens |
| A line appears twice | Check which rate you meant. |
| A quantity was changed | The owner's quantity is kept. |
| A rate cannot be read | It is left empty. |
| More than 2 decimals | The rate is rounded. |
| Amount differs from quantity times rate | The rate is used. |
| A line is missing from the file | Its current rate is kept. |
| Rows from another sheet | They are left out. |

A file that is not an Excel workbook, or not this tender's sheet, is refused.

## When the BOQ is not an app sheet

You see a **Financial envelope** box instead. Choose your priced file and press **Upload financial file**. It is encrypted and sealed at once.

## Sealing

When every priced line has a rate, press **Seal the priced bill of quantities** and confirm the total.

> Sealing cannot be undone. Sealed prices cannot be changed before you submit.

## Submitting

Press **Submit sealed bid**. You need both a technical file and a financial envelope. You then see **Bid received** and a receipt number with the server's time. Keep it.

| Message | What to do |
| Acknowledge issued addenda | Acknowledge the numbers listed. |
| The bid was not accepted | Check the deadline, your prequalification and addenda. |
| The bid could not be confirmed | Refresh before trying again. |
| The bid may already have been received | Refresh and look for the receipt. |
| Your session expired | Sign in again. |

## Revising a sent bid

While the deadline is open, **Submit a bid revision** appears under the receipt.

1. Choose the new technical file and press **Upload revised technical file**.
2. To change prices, upload a new priced file as the replacement financial file. Without one, the current sealed envelope stays.
3. Press **Submit bid revision**.

The named team stays the same. You get a new receipt with the new version number. A sent bid cannot be withdrawn on this page.

## Technical alternatives

This needs a tender that accepts them, and a bid already sent.

1. Type **Option title** (up to 240 characters) and **Technical rationale** (up to 10,000).
2. Press **Create alternative draft**.
3. Attach at least one PDF or picture.
4. Press **Submit alternative**.

The statuses are Draft, Submitted, Under committee review and Decision recorded. A draft can be deleted. Send it before the bid deadline. Put no prices in the text or files. After an addendum, send it again.

## Bid bond

If the tender requires one, the bid bond document is one of your prequalification papers.

## A plan that keeps you out of trouble

| When | What to do |
| On the day you pass | Get the Estimator role, read every issued file. |
| Before the question deadline | Send your questions. |
| While pricing | Watch for addenda and acknowledge them at once. |
| Three days before the deadline | Upload the technical file and add the team. |
| Two days before | Finish rates, check the total, seal. |
| One day before | Submit and save the receipt. |

## Check before you seal

1. No line still needs a rate.
2. The total is in the tender's currency and looks sensible against your own estimate.
3. Rates taken from your library were reviewed one by one.
4. The notes from an Excel upload were all read.
5. Prices appear only in the financial envelope, never in the technical file or an alternative.

After sealing you see that the prices are sealed in your financial envelope, with the sealed total.

## Common questions

### Can the owner see our prices before the opening?

No. Prices stay sealed until the committee opens the envelopes.

### Can two people price together?

The estimator role prices and sends. If prices were changed in another window you are asked to reload, so agree who is typing.

### Is the bid accepted if we uploaded files but did not press Submit?

No. Only **Submit sealed bid** sends the bid, and only the receipt proves it.

### The deadline was extended. Do we need to do anything?

The new date applies to you automatically. You may keep your sent bid or revise it.
`,

  "opening-award": `
## Where to find it

Committee members and the procurement manager open **Tenders**, then **Tender openings**, and press **Open readiness workspace**. From there the opening session is reached. The project's **Tender** stage also has **Bid opening and award**.

## Roles step by step

| Action | Who |
| Set the committee and schedule | Procurement manager |
| Check in as present | Committee chair and members |
| Open the envelopes | Committee chair only |
| Record the minutes | Committee chair only |
| Confirm the minutes | Each member who checked in |
| Recommend | Committee chair |
| Agree or disagree | Members who attended |
| Award | Owner chief executive |
| Accept or decline | Director of the winning company |

## Checking in

The readiness page shows the committee, the scheduled time and **Attendance** as present out of required. From the scheduled time, each appointed person presses **Check in as present** from their own account. This page never shows files or prices.

## Why the envelopes will not open

| Reason shown | What to do |
| The committee has not been configured | The procurement manager saves the committee. |
| The scheduled opening time has not been reached | Wait. |
| Not enough committee members have checked in | More members check in. |
| The bid deadline has not passed | Wait, or if it was extended, set a later opening time. |
| The envelopes are already open | Carry on with the minutes. |

When all is ready the chair presses **Open the envelopes**.

> Opening cannot be undone. If no bids were received, there is nothing to open.

## The opened bids

The table lists each bidder, the time received, the technical score and the financial offer with **Download**. Every download of a price is recorded.

## The price comparison

When bidders priced the app's BOQ sheet, the system totals each bid. The committee members, procurement manager and chief executive can press **Show every line** to see each rate and amount.

- **Lowest rate** is marked.
- Rates more than 30% from the middle rate are marked.
- **Points to check** lists missing lines, unreadable rates and changed quantities.
- **Cheapest by category** shows the lowest bidder per section.
- **Total if empty lines were priced** adds the other bidders' average for lines left empty.

**Download Excel** saves the table. The chair can press **Fill totals from the priced BOQs**. A bid priced outside the app shows that you must enter its total by hand.

## The minutes

1. Enter every company's total, all in one currency.
2. Add remarks (up to 500 characters per bid) and notes (up to 5,000).
3. Press **Save minutes**.
4. Each attendee presses **Confirm these minutes**.

The minutes are final when every attendee confirmed the same version. Saving again makes a new version and cancels earlier confirmations. After a Letter of Award is issued they cannot change, unless it is declined.

## Technical scoring

Scoring is done by the assessors chosen in the set-up. Open **Technical bid review** for the tender, choose a bid and read the technical file and CVs. It never shows prices.

1. For each criterion type a score between its minimum and maximum.
2. Attach the evidence when the criterion requires it.
3. Add a note if you wish.
4. Press **Save assessment**.

Every criterion must be scored. Each save makes a new version, and your latest one counts.

The weighted score places each score between the minimum and maximum, then applies the weights. The bid's technical score is the average of the assessors' latest results.

> Example. Method, weight 60, scale 0 to 10, scored 8. Team, weight 40, scale 0 to 10, scored 6. The result is 72%. With a second assessor at 68%, the bid's score is 70%.

From the same page an assessor can **Request a clarification** from a contractor. It appears on the contractor's bid page. No email is sent.

## Alternatives

1. The consultant's Design Project Director presses **Request committee review**.
2. Each assessor records **Compliant** or **Non-compliant** with a reason.
3. After the minimum number, the named authority records **Admissible** or **Not admissible** with a reason.

It does not change prices, ranking or the award.

## The AI price review

It can be written only after opening, by the chair, procurement manager and chief executive. A company switch, **Committee members can use the AI price review**, can add the other members.

Press **Write review**. You see the lowest bid, the range from lowest to highest, points **To check before deciding**, and possibly a bid marked **AI's pick**. **Write again** makes a new version and **Copy review** copies it. Versions are saved and the monthly AI allowance applies. It can be wrong and decides nothing.

## The recommendation

It opens once the minutes are final.

1. The chair chooses the bid, writes a reason (3 to 2,000 characters) and presses **Send the recommendation**.
2. Each member presses **Agree** or **Disagree**. A disagreement needs a note.

Changing the recommendation starts a new version and members answer again. Each member answers a version once.

## The award

The chief executive can award when the minutes are final and no letter is active.

1. Choose the **Winning bid**.
2. Write the **Reason for the award** (3 to 2,000 characters).
3. If it differs from the committee's pick, say why.
4. Press **Award and issue the Letter of Award**.

| Refusal | Meaning |
| Every attendee must confirm the latest minutes first | Finish the minutes. |
| A Letter of Award is already active | Only one at a time. |
| This bid has not been technically assessed yet | Ask the assessors to score it. |
| This bid scored below the minimum technical score | It cannot be awarded. |
| Choose an opened bid that has not already declined | Pick another bid. |

> The award cannot be taken back by the owner from this page. Check the company and amount before pressing the button.

## The award report

The committee, chief executive and procurement manager can open **Award report** after opening. It lists each bid's technical score, price from the minutes and price rank, the minutes confirmations, and the award with its reasons. The price rank is an order only, not a recommendation. Press **Print or save as PDF**. The print is recorded in the activity log.

## The Letter of Award

Only the director of the awarded company can read and answer it. The status is **Waiting for an answer**, **Accepted** or **Declined**.

- Press **Accept the award**, or
- write a **Reason for declining** and press **Decline the award**.

An answer is given once. If it is declined, the chief executive can award another bid, but not the one that declined. After acceptance the owner can create the [contract](contract) draft.

## A worked example

Three bids open. The totals are 9,800,000, 10,200,000 and 11,500,000 EGP. The pass mark is 70 and the scores are 65, 78 and 82. The lowest bid cannot be awarded because it is below the mark. The chair recommends the second bid. The chief executive awards it. The winning director accepts.

## A checklist for the opening day

1. The evaluation set-up is issued and the committee saved.
2. Each member knows the scheduled time and can sign in with their own account.
3. The bid deadline has passed.
4. Enough members check in.
5. The chair opens the envelopes.
6. The chair records the totals and every attendee confirms.

Assessors should score every opened bid before the award, because a bid with no technical score cannot be awarded.

## Reading the numbers

The minutes hold the official total for each bidder. The system can work it out from a priced app sheet, but the chair still checks it and saves it. In the comparison, a low total with many unpriced lines can mislead: read **Total if empty lines were priced** and **Lines not priced** before judging.

## Common questions

### Can a member confirm for another member?

No. Each attendee confirms from their own account.

### I saved a mistake in the minutes

The chair saves a corrected version and every attendee confirms again, as long as no Letter of Award is active.

### Must the chief executive follow the recommendation?

No, but a reason for differing is required and it appears on the award report.

### Can we award the lowest bid that is below the pass mark?

No. A bid below the minimum technical score cannot be awarded.

### The winner declined

The letter shows Declined with the reason. The chief executive can award another opened bid that meets the rules.

### Is the AI review part of the record?

Its versions are saved with the tender, but it is not in the award report and it is not a decision.
`,
};
