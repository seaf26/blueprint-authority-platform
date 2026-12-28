export const MORE_CONTRACT_EN: Record<string, string> = {
  contract: `## Where the contract pages are

Open the project, then use the **Contract** stage in the side menu. If you work on more than one contract, choose the contract in the bar at the top of the page first. The stage has these pages.

| Menu line | What you do there |
| Overview | See the phase of the contract, the totals, the two gates that open the site, and links to the other pages |
| Draft & BOQ | Commercial terms, bill of quantities, inspection response times and signing |
| Site handover | The three-party handover that opens the site |
| Contract team | Propose people for the site team and see the accepted team |
| Appointments | Appoint the consultant company that supervises the work |
| Programme | The baseline programme and weekly progress |
| Completion | Practical completion certificate and defects |

A page that your role may not open is left out of the menu.

## The Overview page

The page is titled **Contract and mobilisation**. A label near the top shows the phase.

| Phase | What it means | What moves it on |
| Waiting for signatures | The contract is still a draft | Both parties sign |
| Signed · waiting for site handover | The contract is active but the site is locked | All three people sign the handover |
| Site open · baseline programme pending | Work may start, the programme is not approved yet | The consultant approves the programme |
| Site open · programme approved | Both are done | Nothing further is needed here |

The boxes show **Contract value**, **Retention**, **Site** (Open or Locked) and **Baseline programme** (Approved or Waiting for approval). Under **Site release gates** you see "Gate 1 · Legal" (signed contract), "Gate 2 · Possession" (three-party site handover) and a "Warning only" line for the baseline programme. A missing programme warns you but does not lock the site. A figure marked **Not visible to your role** is hidden from you on purpose.

## Creating the draft

The draft is created from the tender, not from the contract pages.

1. Open the tender's **Opening session and award** page after the contractor has accepted the Letter of Award.
2. In the box **Create the contract**, choose the **Contract terms document**.
3. Enter **Retention (%)**, **Payment period (days)** and **Completion date**.
4. Press **Create contract draft**.

| Field | Required | Rules |
| Contract terms document | Yes | One file, no larger than 25 MB |
| Retention (%) | Yes | From 0 to 20 |
| Payment period (days) | Yes | From 0 to 365 |
| Completion date | Yes | Must be after today |

Only the Procurement Manager of the Owner company can do this. There is one contract for each award letter. After creation, the button **Open the contract draft** takes you to it. If you see "The contractor has not accepted the Letter of Award yet." wait for the contractor to accept it.

> Check the terms document before you create the draft. The draft page has no button to replace it.

## The bill of quantities filled in for you

When the tender was priced in the tender's bill of quantities sheet, the draft starts with the winning bidder's lines and prices.

- Priced items keep their quantity and the winning rate.
- A provisional sum becomes one line with quantity 1 and unit LS.
- Lines that carry a rate only, with no quantity to pay for, are left out.
- A line that was not priced arrives without a rate, and the contract cannot be signed until you enter one.
- The discipline is taken from the item's section code. Items with no code are placed under Structural.
- A missing or repeated item code is replaced with a new one such as L001.

Always read through the lines and correct the discipline where needed. The discipline decides which supervision engineer later receives inspection requests.

## Who can open and who can change the draft

| Role | Read the draft | Change terms and lines | Sign |
| Owner Procurement Manager | Yes | Yes | No |
| Owner CEO | Yes | No | Yes |
| Owner Project Manager | Yes | No | No |
| Contractor Director | Yes | No | Yes |

If you have none of these roles you see "Your account has no role on this contract draft."

The top of the page shows **Draft** or **Signed and active**, and three figures: **Contract value**, **Retention held** and **Lines**.

## Commercial terms

The card **Commercial terms** holds these fields. Press **Save terms** to keep your changes. You then see "Terms saved."

| Field | Rules |
| Currency | Comes from the award letter and cannot be edited |
| Retention (%) | 0 to 20, decimals are allowed up to two places |
| Payment period (days) | A whole number from 0 to 365 |
| Completion date | A date in the future |

If something is wrong you see "Check the retention (0–20%), payment period and a future completion date." Correct the field and save again.

## Editing the lines by hand

In the card **Bill of quantities**, press **Add a line** for a new row and **Remove** to take a row out. Nothing is kept until you press **Save bill of quantities**. Saving replaces the whole list with what is on the screen.

| Column | Required | Rules |
| Item code | Yes | Unique in this contract, up to 128 characters, letters, digits, spaces, full stop, underscore, dash and slash |
| Description | Yes | Up to 500 characters |
| Discipline | Yes | Architectural, Structural, MEP, Low current or Civil |
| Unit | No | Up to 32 characters |
| Quantity | Yes | More than zero, up to nine decimal places |
| Unit rate | Yes | Zero or more, up to two decimal places |
| Location | No | Up to 255 characters |

A contract holds from 1 to 2000 lines. The message "Check every line: unique codes, positive quantities and rates with at most two decimals." means at least one row breaks a rule in the table.

## Importing the lines from a CSV file

Open **Import from CSV**. The first row of your file must name the columns.

| Column name | Content |
| item_code | The item code |
| description | The description |
| discipline | architectural, structural, mep, low-current or civil |
| unit | The unit |
| quantity | The quantity |
| unit_rate | The price for one unit |
| location | Optional column |

1. Press **Choose a CSV file**, or paste the text into the box. A file larger than 2 MB is ignored without a message.
2. Press **Replace lines from CSV**. The lines on screen are replaced.
3. Check them, then press **Save bill of quantities**.

The message "The CSV could not be read" gives the line number and the reason: no lines, missing columns, bad or duplicate code, missing description, unknown discipline, bad quantity or bad rate.

## How the totals are worked out

The contract value is the sum of quantity multiplied by unit rate for every line. Retention held is the contract value multiplied by the retention percentage. The following example uses invented numbers.

| Line | Quantity | Unit rate | Amount |
| Concrete | 100 m3 | 2,000 | 200,000 |
| Plaster | 500 m2 | 300 | 150,000 |
| Provisional sum | 1 LS | 50,000 | 50,000 |
| Contract value |  |  | 400,000 |
| Retention held at 5% |  |  | 20,000 |

## Inspection response times

When there is at least one line and every line has a rate, a card **Next step: inspection SLA** appears. Press **Configure the inspection SLA** to open the page **Site inspection response times**.

1. Enter **Standard inspection hours** and **Complex inspection hours**. Both are required and must be more than zero. Up to three decimal places are accepted. The hours are counted around the clock, including nights and weekends.
2. Under **Standard or complex, for each work item**, choose one for every line. The button **Mark all as Standard** sets them all, then you change the exceptions.
3. Press **Save inspection response times**.

The two numbers of hours apply to the whole contract. For each line you only choose which of the two it uses.

The Owner Procurement Manager or the Owner company administrator can do this, while the contract is a draft. After saving, the bill of quantities is locked and you see "The inspection SLA is configured, so the bill of quantities is locked." The commercial terms can still be changed until the contract is signed.

Saving the response times creates a new version of the contract. You can save them again while the contract is a draft. The form opens empty, so enter everything again. Any signature given on the older version no longer counts.

| Message | What to do |
| Enter positive hours and choose a classification for every work item. | Fill both hour fields and choose Standard or Complex on each line |
| This draft Contract changed. Refresh and review the current work items before retrying. | Reload the page, check the lines, then save again |
| Your current Owner access cannot configure these response times. | Ask the Procurement Manager or your company administrator |

## Signing

The card **Signing** shows the **Content fingerprint**, a short code that identifies the exact content being signed. The two signers are the **Owner CEO** and the **Contractor Director**. Each presses **Sign this contract** and sees "Your signature was recorded." Either of them can sign first. When both have signed you see "Both parties have signed. The contract is active."

Signing is refused until all of these are done. The box **Why this contract can't be signed yet** lists what is missing.

- Add the bill of quantities.
- Every line needs a unit rate.
- Set the commercial terms.
- Configure the inspection SLA.

If you press the button while something is missing you see "Signing was refused. These must be done first:" and the people who can fix it are told.

> Check every term and every line before the first signature. There is no button to take a signature back or to reject the contract, and an active contract cannot be edited. Only its payment rules can change later, when both parties agree. See [payment rules after signing](payments).

If the commercial terms or payment rules change after one party has signed, that signature shows "This signature no longer matches the current content." and no longer counts. The same person reloads the page, checks the new content and presses **Sign this contract** again. Nothing else needs to be saved first. The message "The contract changed since you opened it. Reload and review it again." only asks you to reload.

After signing, changes to the work go through variation orders. See [changes and completion](changes-completion).

## Appointing the supervision consultant

Open **Appointments**. The section is **Execution Consultant**. Only the Owner Project Manager can appoint or end an appointment. The Owner CEO can read it.

1. In the box **Choose a consultant company**, pick the company.
2. Press **Appoint**. You see "Consultant appointed."

The list shows **Consultant company**, **Status** (Active, Expired or Ended), **From** and **Until**. An appointment lasts three years unless it is ended sooner, and it takes effect while the contract is Active. **End appointment** ends it at once and that record cannot be brought back, although you can appoint the company again. Consultants can be appointed only while the contract is Draft or Active. If the list is empty, no consultant company is registered and active on the platform yet.

## Giving people their roles

An appointment brings in a company, not a person. The consultant company's administrator then gives each engineer a role on the **Give a role** page. Choose **Colleague**, **Role**, **Where** and **Valid until**. For a supervision site engineer also tick **Disciplines this engineer inspects**. An engineer receives inspection requests only for the ticked disciplines, and with none chosen receives nothing. Owner and contractor company administrators give their own people roles the same way. Nobody can give a role to themselves. See [roles](roles).

## The contract team

The page **Contract team** records the people who do the work and needs an active contract.

The Contractor Site Manager fills in **Propose a team member**. All fields are required.

| Field | Rules |
| Request type | Addition or Replacement |
| Current team member to replace | Only for a replacement, chosen from the accepted team |
| Full name | Up to 240 characters |
| Proposed role | Up to 120 characters |
| Request reason | Up to 4000 characters |
| CV document | The person's CV, a PDF previews best |

Press **Submit for review**. The request shows **Awaiting Consultant review**. The consultant's Supervision Site Engineer opens the CV with **Preview CV**, writes a **Review reason** (required), then presses **Approve member** or **Reject request**. The result is **Approved by Consultant** or **Rejected by Consultant**. The person may not start work before approval. An approved person appears under **Accepted contract team**.

## Common questions

### Can I change a quantity after the response times are saved?

No. The lines are locked. Raise a variation proposal after signing, or ask your administrator before anyone signs.

### Why is there no button to send the contract to the signers?

There is none. Once the terms, lines and response times are complete, tell the two signers to open the draft and sign.

### Does signing open the site?

No. Signing makes the contract active. The site opens after the three-party handover.`,

  "handover-programme": `## Before you start

The contract must be signed and active. A consultant company must be appointed and a Resident Engineer must hold an appointment on the contract. The Owner Project Manager and the Contractor Site Manager must have their roles, or they cannot be chosen as signers.

## The handover page

Open **Site handover** in the Contract menu. The page is **Contract site handover**. The guide **Three steps open the site** marks each step as Done, Now or Next.

| Step | Who |
| Record the handover | Resident Engineer |
| Attach the evidence | Resident Engineer |
| Three signatures | Owner Project Manager, Contractor Site Manager and Resident Engineer |

A badge shows whether the site is available or locked. The page also shows the contract status, the contract version, the handover version, the number of signatures out of three and whether the programme baseline is approved.

## Recording the handover

The Resident Engineer presses **Record the handover**. A window opens.

| Field | Required | Rules |
| Inspection date | Yes | The day of the joint visit |
| Effective date | Yes | The same day or later than the inspection date |
| Owner Project Manager | Yes | Chosen from eligible people |
| Contractor Site Manager | Yes | Chosen from eligible people |
| Site conditions | Yes | Up to 10000 characters |
| Constraints | Yes | Up to 10000 characters |
| Observations | Yes | Up to 10000 characters |

Press **Record handover**, or **Cancel** to close without saving. You do not choose the Resident Engineer signer, it is you. The two other signers must be different people.

The fields describe what you found. If there are no constraints, write that there are none, because the field cannot stay empty.

| Message | What to do |
| An active contract and an appointed Resident Engineer are required before the handover can be created. | Get the contract signed and check the Resident Engineer appointment |
| A current Owner Project Manager and Contractor Site Manager must be available before recording a handover. | Ask each company administrator to give the role |
| Complete the handover fields, dates, and currently eligible signers before recording. | Fill every field and check the two dates |
| Your account is not currently authorized to create a handover for this contract. | Only the appointed Resident Engineer can do this |
| The contract or handover changed. Refresh and confirm the current version before retrying. | Reload the page and try again |

## Attaching the evidence

In **Supporting evidence**, use **Add private evidence before sign-off**, choose one file and press **Attach exact file version**. Good evidence is a signed minute, site photographs or a survey.

- Accepted files are PDF or image files, up to 50 MB each.
- Add files one at a time. You can add several.
- The files are private to this contract and this handover version.
- Use **Preview file** or **Open or download file** to check what was attached.
- There is no button to delete an attachment, so choose carefully.
- Attachments close as soon as the first person signs.

## Signing

Under **Required parties** each person is shown as **Pending** or with the date signed. Each signer opens the page from their own account and presses **Sign this handover**. The three may sign in any order. Signing confirms that you reviewed this exact version. When all three have signed, the site opens and work may start, even if the programme is not approved yet.

| What you see | What it means |
| Attach at least one current file version to this exact handover version before sign-off readiness can proceed. | No evidence has been attached yet |
| Handover signatures are disabled until the contract is active. | The contract is not signed by both parties |
| Your account is not one of the three designated signers for this handover. | Only the three named people can sign |
| Your sign-off is already recorded. | Nothing more is needed from you |
| The handover changed or was already signed. Refresh the page. | Reload and look at the current version |

The box **Why you can't sign this handover** explains what is still missing.

## Correcting a handover

A recorded handover cannot be edited. The Resident Engineer presses **Revise handover**, changes the details and presses **Create revised handover version**. The two other signers stay the same. The old version and its signatures are kept in the history.

> Revising locks the site again until all three people sign the new version. Attach the evidence to the new version before anyone signs.

## Drawings on this page

The page also lists **Field-ready drawings** and, separately, **Historical drawings — not for site use**. Build only from the field-ready list.

## The programme page

Open **Programme** in the Contract menu. The page is **Contract programme**. Its guide shows four stages: the contractor uploads the programme, it is submitted for review, the consultant approves the baseline, then weekly progress is reported against it. A badge shows **Pending approval** or **Baseline locked**. The summary shows the latest version, the number of activities, how many are on the critical path and the planned completion beside the contract completion date.

| Role | What it may do |
| Contractor Site Manager | Upload, edit, save, submit and report weekly progress |
| Resident Engineer | Review, approve or reject, and override the completion date |
| Planning Engineer of the consultant | Review, approve or reject |
| Owner Project Manager and Owner CEO | View, including the progress comparison |

The section **Contract terms** has **Preview pinned terms** to read the terms document next to the programme.

## Step 1: pick the programme file

Choose a file and press **Read and attach the file**.

- A Primavera P6 export in XER or Primavera PM XML format, holding one project only.
- Or a CSV file.
- The file can be up to 20 MB and hold up to 5,000 activities.

In P6 use File then Export and choose XER or Primavera PM XML. Summary and level-of-effort activities are skipped and you are told how many. The reading may also list planning warnings such as open ends, negative float or simplified links. They do not stop you, but check them. Missing dates must be corrected.

A CSV file must have these eleven column names in the first row, in this order: activity_id, discipline, planned_start, planned_end, duration_days, calendar_ref, predecessors, resources, milestone_ref, critical_path, cash_flow. Write dates as year-month-day, for example 2027-03-15. Separate several predecessors or resources with the upright bar character. Write true or false for critical_path. Predecessors must exist in the file, may not point to the same activity and may not form a circle.

| Message | What to do |
| This file is not a readable Primavera P6 export. | Export again from P6 as XER or Primavera PM XML |
| The P6 file contains more than one project. | Export only this contract's project |
| CSV headers do not match | Copy the column names exactly |
| CSV row is malformed | Correct the row number shown |
| The CSV has no activity rows. | Add at least one activity |

## Step 2: check the activities

Press an activity to edit it, or **Add activity** for a new one. A row marked **Needs a fix** must be corrected.

| Field | Required | Rules |
| Activity ID | Yes | Unique, up to 120 characters |
| Discipline | Yes | Up to 120 characters |
| Planned start | Yes | A date |
| Planned end | Yes | Not before the planned start |
| Duration (days, optional) | No | 1 to 36500 |
| Calendar reference | No | Text |
| Predecessor IDs (comma separated) | No | Existing activity IDs |
| Resources (comma separated) | No | Up to 100 |
| Milestone reference | No | Fill it for milestones |
| Critical path activity | No | A tick box |

Press **Done** to close the box, or **Remove activity** to delete it from this version. **Show the Gantt chart** draws the activities with today, the contract completion date and the critical path.

## Step 3: save and submit

1. Enter the **Planned completion date**.
2. Press **Save draft**. This keeps your work and links the file.
3. Press **Submit for review**. This sends that exact version to the consultant.

Submit for review opens only after a file is attached and the draft is saved. If you leave with unsaved work you are warned.

| Status | Meaning | What happens next |
| Draft | Being prepared | Save again as often as needed, then submit |
| Submitted | With the consultant | Locked until reviewed |
| Approved | This is the baseline | Weekly progress starts, the baseline cannot be replaced |
| Rejected | Sent back with a reason | Correct it and save, which makes a new version |

## The consultant's review

In **Consultant review**, the reviewer presses **Approve exact version** or **Reject with reason**. A reason is required to reject. A comment in **Reason or reviewer comments** is optional for a normal approval. Nobody can review a draft they prepared themselves.

Approval needs the planned completion date to equal the contract completion date. If it differs, only the Resident Engineer can approve, by ticking **Resident Engineer date override** and writing the reason. Otherwise you see "Not approved: the planned completion date is not the contract completion date." If you tick the box when the dates match, untick it and approve again.

> Approval locks the baseline. Check the activities and dates carefully, because an approved programme cannot be swapped for another.

The contractor who submitted gets "Your programme version was approved" or "Your programme version was returned with a reason" under **Programme decisions**. Use **Mark read** or **Mark all read**.

## Weekly progress

Weekly progress appears after the baseline is approved, while the contract is Active.

1. Choose **Week ending**.
2. Tick **Include this activity in the report** for each activity you report.
3. Enter **Percent complete** from 0 to 100.
4. Add **Actual start** and **Actual end** if they apply. The end cannot be before the start, and neither can be after the week ending date.
5. Press **Submit weekly report**.

You report a percentage and actual dates, not quantities. There is no draft for a weekly report, it is sent when you press the button. One report is accepted for each week. To fix a mistake, choose the report in **Correct a prior report (optional)** for the same week and write the **Correction reason**. The old report stays in the history, marked as superseded. A report that was already corrected cannot be corrected again, correct the newer one.

## Reading the comparison

The Owner CEO, Owner Project Manager, Resident Engineer and Planning Engineer can compare progress with the baseline. It shows the difference in calendar days at the end of an activity and flags **Critical activity is delayed** where an activity on the critical path is late. If a named milestone is reported finished after its planned end, it also appears as a penalty source for the Owner to review. See [changes and completion](changes-completion).

## Common questions

### The site is still locked although I signed

All three signatures are needed. Check which person still shows Pending.

### Can the programme be submitted before the handover?

A draft can be prepared while the contract is Draft or Active. The handover and the programme are separate, and neither waits for the other to open the site.`,

  payments: `## The idea in one minute

A claim is for a quantity of work that has already passed inspection with grade A or B. It moves through five people in turn. No money is moved by the app. Finance pays through the bank and then records that payment here.

| Step | Who | Result |
| 1 Claim | Contractor Site Engineer | Quantity claim submitted |
| 2 Check | Quantity Surveyor of the consultant | QS certified |
| 3 Certify | Resident Engineer | RE certified, the payment period starts |
| 4 Approve | Owner CEO or Owner Finance | Owner instruction recorded, unpaid |
| 5 Pay | Owner Finance records, Contractor Director confirms | Part paid or Paid |

The same person cannot take two of these steps on one claim.

## Opening the page

Choose **Payments** in the project's side menu. The page has four tabs.

| Tab | What it holds |
| To do | The forms and queues waiting for your role |
| History | Past claims, decisions, approvals and payments |
| Variations | Change proposals and their decisions |
| Completion | A read-only history of completion and defects |

If you see "Nothing is waiting for you here right now." nothing needs your action. Claims need an open site, so the handover must be signed first. A company that needs a subscription sees "An active company subscription is required before your company can submit operational Contract changes." with the link **Review billing**.

## The Owner's summary

Owner-side readers see the title **Payments** with four figures: **Waiting for your approval**, **Approved by the Owner**, **Verified paid** and **Balance outstanding** with the number past the due date. Below is the path **From claim to payment** and two tables.

| Table | Columns |
| Waiting for your approval | Claim, RE certified, Gross, Retention, Net, Payment due |
| Payment certificates | Certificate, Approved on, Approved amount, Verified paid, Balance, Payment due, Status |

A certificate is **Unpaid**, **Part paid**, **Paid** or **Not available**, and **overdue** is added when the due date has passed with a balance left. The certificate table can be exported as CSV. **Download accounting file (CSV)** gives one row per approved certificate and per verified payment, oldest first, for accounting software.

## Step 1: the contractor's claim

Open **Submit quantity claim** on the To do tab.

1. Choose a work item in **Choose a work item**. One claim covers one work item, so the units stay the same.
2. Read each accepted quantity. You see its grade and the figures **Accepted**, **Already claimed** and **Available**.
3. Type a **Claim quantity** beside the ones you want. Leave the others blank.
4. Press **Save draft** to finish later, or **Submit quantity claim** to send it.

- A quantity can have up to nine decimal places and cannot exceed what is Available.
- Grade C must be corrected and inspected again. Grade D must finish its non-conformance workflow.
- A grade B quantity carries a condition. It can be claimed while that condition is open and recorded against your company.
- A draft does not reserve quantity. Someone else's claim can use it first.
- **Discard unsent draft** asks "Discard this unsent claim?". Choose **Keep editing** to go back. The history of the draft is kept.

After sending you see "Quantity claim submitted. It is not certified or paid." A submitted claim cannot be withdrawn or edited.

| Message | What to do |
| Enter a positive claim quantity for at least one accepted Site item. | Type a quantity above zero |
| A claim quantity exceeds what remains accepted. Refresh and review the available quantities. | Reload and lower the figure |
| The Contract or accepted Site sources changed. Refresh and check the current quantities. | Reload and check again |
| No unclaimed accepted Grade A or B quantities are available. | Get an inspection graded A or B after the handover |

## Following your claims

**Your quantity claims** lists the company's claims, newest first, without payment or bank details. The stages are **Submitted**, **QS certified**, **Returned to QS for correction**, **RE certified** and **Owner instruction recorded**. When the Resident Engineer returns a claim, press **Prepare corrected claim**, change the quantities and submit. **Cancel correction** drops it. Each returned claim can be corrected once.

## Step 2: the Quantity Surveyor

The card is **QS quantity certification**. Press **Review claim**. You see the contract item, the contractor's inspection evidence and how much is still supported.

| Field | Required | Rules |
| Independently measured quantity (optional) | No | For comparison only |
| Certified quantity | Yes | Not above the submitted quantity or the supported amount |
| Reduction reason | Only when reducing | Explain why |
| QS decision evidence (optional) | No | Supporting file |

Press **Certify quantity**. You see "QS decision recorded". You cannot certify more than the contractor submitted. If you see "Submitted quantity exceeds the remaining accepted quantity" reduce your figure to what is supported.

> A certification cannot be edited afterwards. A mistake can only be fixed if the Resident Engineer returns the claim.

## Step 3: the Resident Engineer

The card is **Resident Engineer certification**. Review the Quantity Surveyor's figures and reasons, then choose one.

- **Certify and start payment clock** accepts the QS figures. The payment period starts that day. This does not approve payment or mark anything paid.
- **Return to QS** sends it back. First write at least five characters in **Comments for the Quantity Surveyor**. The original record is kept and a corrected claim goes through the QS and the Resident Engineer again.

The due date is the day of certification plus the contract's payment period. With a 30 day period, certifying on 1 March gives a due date of 31 March. The day is taken on universal time (UTC).

## How the amount is calculated

For each line, the certified quantity is multiplied by the contract unit rate. The lines are added to give the gross amount. Retention is the gross amount multiplied by the contract retention percentage. The net is gross minus retention. The example below uses invented numbers.

| Item | Amount |
| Certified quantity 40 m3 at a rate of 2,000 | 80,000 |
| Gross | 80,000 |
| Retention at 5% | 4,000 |
| Net payable | 76,000 |

The box **Money preview (indicative)** shows Gross, Retention, Net payable and Payment due. It is a guide. The amount that counts is the one the Owner records. If you see "Some lines have no contract rate" the total is incomplete.

## Step 4: the Owner approves

The card is **Owner IPC instruction queue**, for the Owner CEO or Owner Finance. Press **Review claim**.

| Field | Required | Rules |
| Approved payable amount (for example 142500.00) | Yes | A positive figure in the currency, with up to two decimals where the currency uses them |
| Currency code | Yes | Three capital letters such as EGP |
| Owner-approved payable evidence | Yes | PDF, JPEG or PNG up to 20 MB |

1. Type the amount, or press **Use the net amount** to copy the preview.
2. Type the currency code.
3. Choose the evidence file and press **Upload payable evidence**.
4. Press **Record Owner instruction**.

The small help line under the form mentions minor units, but type the normal amount, for example 76000.00. You see "Owner instruction recorded." and the status is unpaid.

> Check the amount and the currency twice. An Owner instruction and its approved amount cannot be changed.

| Message | What to do |
| Upload the payable evidence before issuing the Owner instruction. | Press the upload button first |
| Enter a three-letter ISO currency code in uppercase. | Type a code such as EGP |
| Enter a positive amount in the currency | Remove letters and use a figure above zero |
| Choose a non-empty PDF, JPEG, or PNG file up to 20 MiB. | Pick another file |
| Your current account cannot perform this payment action. | Check your role, and that you did not take an earlier step on this claim |

## Disputing a certified claim

Before recording an instruction, the Owner CEO or Owner Finance can disagree. Write at least five characters in **Reason for dispute** and press **Dispute and request RE re-review**. The instruction is paused. The Resident Engineer sees **Owner IPC disputes**, presses **Review dispute**, writes at least five characters and presses **Record RE response**. The response does not change any quantity or amount. After it, the Owner can record the instruction. Both sides can be read in **Owner IPC dispute history**. A dispute cannot be opened after an instruction.

## Quantity disputes by the contractor

This lets the Contractor Site Manager object to a QS reduction. It works only when the contract has it enabled. Otherwise the page shows "Quantity disputes are not enabled for this Contract". Where it is enabled, the contractor presses **Submit dispute** on a reduced line that has QS evidence, the Resident Engineer uses **Record RE decision** with a figure, a reason and evidence, the contractor may **Escalate to Owner**, and the Owner presses **Record Owner determination**. The claim itself is not changed.

## Step 5: recording a payment

Only **Owner Finance** can record a payment. The person must not be the one who submitted, checked, certified or approved that claim. So a company needs a second person when its finance officer gave the approval. Open the **History** tab, go to **Payment status history** and the **Verified payment position**, then **Record a verified manual installment**.

| Field | Rules |
| Installment amount | Above zero and not more than the balance due |
| Transfer currency code | The same currency as the approval |
| External transfer reference | The bank reference, 3 to 128 characters, letters, digits and the signs . _ : / - with no spaces |
| Transfer date and time with UTC offset | Written like 2027-03-20T14:30:00+02:00 |
| Transfer evidence files | 1 to 10 PDF, JPEG or PNG files, each up to 20 MB |

Press **Upload selected evidence**, then **Record verified installment**. This does not send money, it records a transfer already made. The same transfer cannot be recorded twice.

Part payments are allowed. In the example, approved 76,000 and a first transfer of 50,000 leaves a balance of 26,000 and the status **Partially paid**. A second transfer of 26,000 makes it **Paid**.

## Confirming receipt

The **Contractor Director** finds the installment in the payment position and presses **Confirm receipt**. You see "Your receipt confirmation was recorded." Until then it shows **Receipt confirmation pending**. Confirm only money that has arrived, because a confirmation cannot be undone.

## Payment rules after signing

A contract signed without payment rules can get them later, and rules already in force can change. Open **Payments**, then **Payment rules**.

1. The Procurement Manager fills in the form and presses **Send to the owner's CEO**.
2. The Owner CEO checks it and presses **Confirm the new rules**, or **Refuse with a reason**.
3. The Contractor Director does the same. The contractor sees the rules only after the Owner CEO confirmed them.

The first time, the form also asks for the starting figures: where the contract stands today in your own accounts.

| Starting figure | What to type |
| Value of work so far | All work paid or approved up to today, before retention and tax |
| Advance paid, and taken back so far | Asked only when the advance was already paid |
| Retention held now | What was held and not returned |

The new rules start with the next certificate approved after both confirm. That certificate is No. 1 under the rules. Certificates approved before keep their amounts and do not change. The starting figures count towards the advance still to take back and towards the retention limit.

> The starting figures already include the work done before. Do not claim that work again, including variation work that was paid outside the app.

| You see | What it means |
| Out of date | Another certificate was approved after the rules were prepared. The Procurement Manager withdraws them and prepares them again |
| The rules changed after you opened the page | Nothing was saved. Check the latest rules and answer again |
| The advance was already approved, so its percentage cannot change | Keep the advance percentage. The other rules can still change |

A mistake is never edited. The Procurement Manager presses **Withdraw** and prepares the rules again with the answers still filled in. The retention percentage itself was signed with the contract and does not change here.

## What is not available yet

The final account is not handled in the app yet. The advance, and returning the retention, are on the **Advance and retention** page. They work only on contracts with payment rules. See [returning the retention](changes-completion).

## Common questions

### Why can't I see a queue?

A queue appears only for the right role with a current appointment on this contract. See [roles](roles).

### Why did the message say the claim changed?

Someone acted on it since you opened it. Reload the page and review it again before repeating your action.`,

  "changes-completion": `## Which tool to use

| Situation | Use |
| Something on site should change | Change Request form |
| The change needs formal scope and value approval | Variation order proposal |
| The Owner wants to review delays and repeated rejections | Penalty source candidates |
| The work is practically finished | Practical completion certificate |
| A fault appears after completion | Defect report |

None of these changes the signed bill of quantities, the contract value or a payment claim by itself.

## Change Request

A **Change Request** is a site form filled in by the contractor and answered by the consultant. Open it from the site forms or follow it in **Change log** under the Site stage, which lists change requests and variation orders of one contract together.

| Field | What to write |
| Change | A short title, required, up to 200 characters |
| Reason | Owner request, Design change, Site condition, Error or omission in documents, Authority requirement or Other |
| Work item | The contract item affected |
| Description of the change | What should change, required |
| Drawing / instruction reference | The drawing or instruction number |
| Estimated cost (EGP) | Your estimate, up to two decimals |
| Estimated time impact (days) | Your estimate, up to 3650 |

The consultant answers with **Consultant decision** and comments.

| Decision | What it means |
| Proceed to a variation order | A formal proposal should follow |
| More information needed | Supply the missing detail |
| Rejected | The change is not accepted |

When the decision is to proceed, the form shows **Open a variation order proposal**. It opens the Variations tab with the fields filled in from the request and a note that nothing has been sent. Check every field before you record it.

## Variation orders

Open **Payments**, then the tab **Variations**. The contract must be active and the site open. The page records proposals and two decisions, and shows the payment of approved variations.

| Role | What it may do |
| Contractor Site Manager | Raise a proposal and revise their own |
| Resident Engineer | Raise a proposal, revise their own, and give the scope decision |
| Owner CEO | Give the value decision |
| Other contract roles on the owner, contractor and consultant side | Read the history, according to role |

## Raising a proposal

Fill in **Raise a variation proposal**. Complete every field.

| Field | Rules |
| Contract work item | Choose from the current contract items |
| Origin of change | Where it came from, up to 2000 characters |
| Reason | Why, up to 4000 characters |
| Changed scope | What changes, up to 8000 characters |
| Estimated value (entered by proposer) | Digits with an optional decimal point, no commas |
| Currency | For example EGP, up to 32 characters |
| Estimated time impact | For example 10 days, up to 2000 characters |
| Evidence FileVersion IDs (one UUID per line) | At least one and at most 20 file identifiers, no repeats |

Press **Record proposal**. You see "The versioned variation record was saved."

The evidence box takes file identifiers, not file uploads. The page states that these are references only: the files are not checked or previewed here. Keep the actual documents where the reviewers can find them.

## The two decisions

Under **RE scope decision** and **Owner CEO value decision**, choose **Approve** or **Reject**, write the **Decision rationale** (required, up to 4000 characters) and press **Record decision**. The two can be given in either order. Each role decides once on each version.

| Status | Meaning |
| Proposed | No decision yet |
| RE scope approved | The Resident Engineer approved, the Owner has not decided |
| Owner value approved | The Owner approved, the Resident Engineer has not decided |
| Rejected | At least one of the two rejected |
| Approved by both | Both approved |

> A decision cannot be changed. To answer a rejection, the person who raised it submits a new version, and both decisions are needed again.

To revise, press **Submit a new version** on your proposal. It stays linked to the same work item and older versions remain in the history. After both approvals it can be revised only if its value can't be paid as written. A proposal marked "This proposal is for an earlier Contract version." can be read but not acted on.

Approval does not change the contract price. The value is paid through payment claims, as the work is done.

## Paying an approved variation

The contract needs payment rules that both parties agreed. The value must be in the contract's currency with at most 2 decimals; otherwise submit a new version and have both decisions recorded again.

| Step | Who | What they do |
| 1 | Contractor Site Engineer | Open **Payments**. Under **Variation work waiting for you**, type the percentage done to date and press **Claim this work** |
| 2 | Quantity Surveyor | Check the percentage. A lower one needs a reason |
| 3 | Resident Engineer | Certify it. A lower one needs a reason. The payment period starts |
| 4 | Owner CEO or Owner Finance | Open the certificate and approve the amount |
| 5 | Finance and contractor | Record the payment and confirm receipt, as for any certificate |

The percentage is the total done since the variation started. It must be above what was already approved and can't pass 100. Until the claim is approved, the person holding it can **Send back** with a reason; nothing is paid for it and the contractor claims again. One variation has one claim under way at a time.

| Message | What to do |
| Complete every required field and enter valid exact IDs. | Fill every field and check the identifiers |
| A decision for this role and version already exists. | Nothing to do, reload to see it |
| The Contract or proposal changed. Refresh and review the exact current version. | Reload and read the newest version |
| This action is unavailable under your current role or Contract grant. | Check your role and appointment |

## Penalty source candidates

This is a list of facts the Owner may want to judge under the contract's penalty rules. Open the project page, find the active contract and press **Review candidates**.

The page is a review queue only. It does not decide who is at fault, calculate a charge or change any payment. There is no button to approve or apply a penalty.

| Part of the page | What it lists |
| Consultant response breaches (first list) | Inspections the consultant did not answer in the agreed hours |
| NCR response deadlines | Manual non-conformance responses that are overdue |
| Shop drawing rejection candidates | The third and every later rejection of a shop drawing |
| Reported milestone date variances | Milestones a weekly report shows finished after their planned end |

The shop drawing and milestone lists are read by the Owner company administrator. The first list shows the original due time, the time adjusted for a verified system outage, the escalation time, the hours elapsed and the response grade if there is one. The status is **Awaiting exact issued penalty-rules source** or **Pending human review — not an approved charge**. Where an issued penalty rules file is linked to the record, you can open it. Use **Previous** and **Next** to move between pages.

## The completion page

Open **Completion** in the Contract menu. The page is **Practical completion and defects**. It can be read by the Owner CEO, Owner Project Manager, Contractor Site Manager, Resident Engineer and Planning Engineer. Each person sees under **Available actions** only what they may do. The same history can be read on the Completion tab of Payments.

| Action | Who |
| Save completion settings | Owner CEO |
| Issue certificate | Appointed Resident Engineer |
| Countersign exact certificate version | Owner CEO |
| Report defect | Owner CEO, Owner Project Manager, Contractor Site Manager or Resident Engineer |
| Append correction | One of those roles, from the responsible company |
| Record closure decision | The role named in the settings |

The contract must be active.

## Completion settings

The Owner CEO sets two values.

- **Defects liability duration (days)**, from 1 to 36500. Take it from the contract terms document.
- **Closure authority role ID**, the role that will accept or reject defect corrections. This is an internal role identifier. Ask your system administrator for the exact value.

Press **Save completion settings**. Both fields are saved together, and a field left blank is cleared. Without a closure role nobody can close a defect, and the page says so.

## Issuing and approving the certificate

The Resident Engineer fills in:

| Field | Rules |
| Effective date | The date completion takes effect |
| Outstanding items (one per line) | Optional, up to 100 items of up to 2000 characters |
| Evidence FileVersion IDs (comma separated) | Optional, up to 30 identifiers of files belonging to this contract |

Press **Issue certificate**. It shows **Awaiting Owner CEO countersignature**. The Owner CEO reads it and presses **Countersign exact certificate version**. The certificate is **Effective certificate** only when it has been countersigned and the defects duration is set.

A certificate cannot be edited. Issuing again creates a new version, and only the latest version can be countersigned. A countersignature cannot be removed.

The defects period starts on the effective date and ends that many days later. For example, an effective date of 1 June 2027 and a duration of 365 days gives an end date of 31 May 2028.

## Defects

While the date is inside the defects period, a permitted person fills in:

| Field | Rules |
| Defect description | Required, up to 10000 characters |
| Responsible company UUID | The identifier of the owner company, the contractor or an appointed consultant |
| Evidence FileVersion IDs (comma separated) | Optional, up to 30 |

Press **Report defect**. The defect is **Open**. Before the certificate is effective, or after the period ends, the report form is not offered and a late attempt is refused.

Someone from the responsible company then writes a **Correction record** and presses **Append correction**. Each correction is added to the history and none replaces another. If you see "No open current defects are assigned to your company for correction." the open defects belong to another company or to an older certificate.

The closure authority chooses **Accept correction** or **Reject correction**, writes the **Decision reason** (required) and presses **Record closure decision**. Accepting closes the defect. It is possible only after at least one correction has been recorded. Rejecting keeps it open for another correction.

> A closed defect cannot be reopened. Check the correction on site before you accept it.

| Message | What to do |
| Action recorded. Workspace refreshed. | It worked |
| Action could not be recorded. | Check the fields, identifiers and dates, and that the correction exists before accepting |
| The record changed. Reload and review the latest version. | Reload the page |
| Your current scoped access does not allow this action. | Ask your company administrator about your role |

## What completion does not do

These records do not pay anything and do not produce a final account. They decide when the retention can be returned. See [payments](payments) for certificates and [site quality](site-quality) for non-conformance work during construction.

## Returning the retention

This works on contracts with payment rules. Open **Payments**, then **Advance and retention**. The card **Returning the retention** shows two payments, and lists what each one still waits for.

| Payment | Opens when | Amount |
| Payment at completion | The certificate is countersigned, its date has come and the defects duration is set | The contract's completion share of what is held that day |
| Last payment | The defects period has ended and no defect is open | Everything still held |

1. The Owner CEO or Owner Finance presses **Approve returning it** and confirms the amount.
2. A different person in Owner Finance records the bank transfer with its proof.
3. The Contractor Director confirms it arrived.

Each payment is made once and an approval cannot be undone. If the contract works out VAT or a deduction on the amount after retention, it is included here. If the last payment opens before the first was approved, both are returned together. Certificates approved between the two still hold retention. Once the last payment is approved, later certificates hold none.

## Common questions

### Why is the certificate not effective?

Either the Owner CEO has not countersigned it or the defects duration is empty. The history on the Completion tab of Payments says which one is missing.

### Where do I find a file or company identifier?

These pages ask for identifiers and do not offer a picker. Ask your company administrator for help before you fill in the form.`,
};
