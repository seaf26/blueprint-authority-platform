export const MORE_SITE_EN: Record<string, string> = {
  "site-inspections": `
## The whole path of one inspection

An inspection moves through several hands. Knowing the order helps you see whose turn it is when something seems stuck.

1. The contractor site engineer submits a shop drawing and the consultant approves it for field use.
2. The contractor site engineer sends an inspection request for work that the approved drawing covers.
3. The supervision site engineer of the discipline claims it, or the resident engineer sends it to one engineer.
4. The engineer who holds the request inspects and records a grade from A to D.
5. A or B adds the verified quantity. C goes back for correction. D opens a non-conformance report.
6. A grade C or D can be disputed by the contractor site manager.

## The Site page

Open **Site** from the project menu. You only see the parts your role can use, so two people on the same contract may see different pages.

- Work saved with no signal is listed first, under **Waiting to send**.
- **Drawings on this phone** shows the drawings kept for use without signal.
- **Site command center** shows counts: overdue inspections, open inspections, unanswered RFIs, open NCRs, drawings awaiting review, recent progress reports and pending meeting actions. Press **Refresh overview** to reload them.
- **Create a site record** offers the forms your role can use. Press one to open it, and **Close form** to put it away.
- Below come the queues waiting for your action, then the history of drawings, questions and inspection requests.

In the command center you can also use **Mark all read**, and mute categories of notices you do not want to see.

## Shop drawings in detail

The contractor site engineer submits one PDF against a current approved design drawing. If no approved design drawing exists for the work, the page says there is nothing to submit against, and you wait for the design approval. See [drawings](drawings).

| Field | Needed | Notes |
| Design revision | Yes | The approved design drawing you are detailing. |
| Drawing number | Yes | Up to 128 characters. |
| Drawing title | Yes | Up to 255 characters. |
| Submission type | Yes | New drawing, or revise an existing drawing number. |
| Proposed drawing PDF | Yes | PDF only, up to 20 MB. |

Press **Submit drawing**. If the connection fails, press **Retry submission** and do not change anything first. The disciplines are architectural, structural, mechanical, electrical and plumbing.

### Reviewing a shop drawing

The supervision site engineer of the drawing's discipline opens **Contractor drawing review**. A reason must be written before any of the three decisions.

- **Approve for field use** makes the drawing usable on site and unlocks inspection requests for the work it covers.
- **Reject drawing** refuses it.
- **Revise and resubmit** sends it back for a new version.

Every decision is kept in **Drawing decision history**. After a negative decision you may see a warning such as "Warning 1 of 2". No money is taken or proposed. From the third negative decision the drawing goes to the shop drawing escalation history, which is for reading only.

The contractor site engineer or site manager can press **Challenge this decision**, write a reason and include the submitted drawing as evidence. The challenge is recorded and receipted. The system does not judge it for you.

## The inspection request form

Only the contractor site engineer of the awarded company sends it. The contract must be signed and the site open, and an approved shop drawing must cover the item. If the page says there is no work ready for inspection, one of these is missing.

| Field | Needed | Notes |
| Reinspect a Grade D issue | No | Choose it only when asking to check a repaired non-conformance. |
| Official answer related to this work | No | Link an answered question. |
| Contract work item | Yes | An electromechanical line is listed once for each trade. |
| Approved field drawing | Yes | Hidden when only one drawing fits. |
| Location / grid | Yes | Up to 128 characters, often filled from the work item. |
| What work is ready | Yes | Up to 255 characters. You can speak it. |
| Photo | Yes | JPEG, PNG or WebP, up to 20 MB. |
| Inspection type | Yes | Standard or Complex. |
| Proposed inspection window | No | Give both start and end, or neither. The end cannot be before the start. |
| More details | No | Extra explanation. |
| Voice notes | No | Up to 3, each up to 2 minutes. |

For a voice note press **Record a voice note** and then **Stop recording**. If the browser blocks the microphone, allow it in the browser settings. Press **Send inspection request**. Each request gets a number on the contract, and you see a confirmation with that number.

The time the consultant has to answer comes from the response hours set in the contract for that work item. Where none is set you see that no deadline is set.

### Messages you may meet

- The photo upload was not confirmed: keep the page open and send again.
- The connection was interrupted: retry the same request without changing it.
- The source changed while you were preparing the request: refresh the page and check the current approved drawing.
- The inspection window is wrong: give both times, with the end after the start.
- Leaving with unsent work asks you to confirm first.

## Snap and speak

This appears only when the AI helper is turned on for your company. See [AI helpers](ai-helpers).

1. Press and hold the button to take a photo and speak at the same time, or tap it to open the camera.
2. Say what is ready for inspection, then release.
3. Press **Fill in the form** if it has not started by itself.
4. On **Check and send**, read Area, Work item, Drawing, What is ready, and Type and dates. Tap a line to change it.
5. Use **Show all fields** to see the full form, or **Start again** to discard the draft.
6. Press send. Nothing leaves your phone as a request until you do.

> Drafts are made by AI and can be wrong. Always read every line.

What you say while holding is kept as a voice note, and holding again replaces it. If your company has used its drafts for the month, or the assistant is busy or turned off, choose **Fill in by hand**. If the camera is blocked, allow it in the browser.

## Working without signal

When there is no signal, the request is saved on the phone with a message that it will be sent by itself. It appears under **Waiting to send**. The official time is when it arrives, and the record shows both the time saved on site and the time it arrived.

| Status | Meaning | What to do |
| Waiting for signal | Saved, not sent yet. | Wait, or press Send now when you have signal. |
| Server busy | It will try again. | Wait. |
| Sign in again to send | Your session ended. | Sign in, then it sends. |
| Not accepted | Kept as a draft. | Read the reason, fix it or remove it. |

**Remove** then **Remove for good** deletes the item from the phone. It was never sent and cannot be brought back. A phone that does not reach the server for 7 days removes everything kept on it, and a warning tells you how many days are left.

To keep drawings for site use, choose the option to keep current drawings on this phone from the contract handover page. Update them from the Site page. Old revisions are removed by themselves.

## Claiming and sending requests

Open **Site inspections**. You can order the list by submission time or by soonest deadline. Ordering changes only your view.

- A supervision site engineer of the discipline presses **Claim inspection**. The record opens ready for grading.
- The resident engineer chooses a site engineer and presses **Send to engineer**. The engineer is notified.
- The resident engineer can also press **Reassign inspection** and choose another eligible engineer. The original deadline does not change.

If a request is already claimed you cannot claim it. If your role cannot claim, the page tells you why and lets the resident engineer know. If no engineer has the discipline, ask your company administrator to set it in the role settings. See [roles](roles).

The resident engineer can coordinate overlapping inspections between contracts: set an execution order, arrange a joint inspection or record a release condition, with a reason and a private instruction for each contractor. The record cannot be changed afterwards and does not alter the requests themselves.

## Recording the grade

Only the engineer holding the request can grade it, and only once. The form starts on C, so choose deliberately.

| Grade | Quantity | Text needed | Photos |
| A | Verified quantity | None | At least one |
| B | Verified quantity | Open condition | At least one |
| C | None | Reason | At least one |
| D | None | Reason | At least one |

The verified quantity must be above zero and no more than what remains on the signed contract. The page shows the contract total, the accepted amount so far and the remainder. A and B are hidden when nothing remains. Press **Record Grade** followed by the letter. A recorded grade cannot be edited.

The record moves through the states Submitted, Claimed, Accepted, Correction required and Rejected.

### After a grade C

The contractor site engineer adds **Corrected evidence** and presses **Upload and resubmit correction**. This creates a follow-up inspection, and the record keeps the history of corrections.

### After a grade D

1. A non-conformance report is raised from the inspection.
2. The contractor site manager fills in the action taken, the time it was completed (not in the future) and a correction photo, then presses **Submit response**.
3. The contractor site engineer can send a new inspection request choosing that Grade D issue.
4. The supervision site engineer reviews and may keep it open with further instructions.
5. **Close after Grade A** is possible only after a linked reinspection is accepted with grade A. No quantity is added by closing.

## Disputing a grade

The contractor site manager presses the dispute option on a grade C or D record, writes the reason, selects at least one piece of inspection evidence and presses **Submit dispute**.

1. The resident engineer reviews and records **Upheld** or **Overturned**.
2. The contractor site manager may escalate.
3. The owner chief executive gives the final decision and release.

Press **Record action** at your step. A follow-up inspection that depends on the disputed one may be held until the release is recorded.

## System outages

If the system was down, the owner company administrator can record it under **Report a system outage** with a start, an end and an evidence file up to 20 MB, then press **Upload and verify outage**. Inspection due times are adjusted.

## Printing

Open **Records to print**. Under inspection requests you can print the whole log or one item. In the print window choose "Save as PDF" and paper size A4. The same page prints shop drawing submittals, questions, non-conformance reports, change orders and meeting minutes. A list may say there is nothing yet, or that you cannot see it.

## A worked example

A ground floor slab rebar is ready. The site engineer checks that the structural shop drawing is approved, opens Site, presses **Inspection request**, picks the reinforcement line, types "Ground floor, grid A to B" and "Slab bottom and top steel tied", adds a photo and sends. The supervision engineer claims it, finds spacing slightly off at one bay, and records grade C with a reason and a photo. The site engineer corrects the bars, uploads corrected evidence and resubmits. The follow-up is graded A with the verified quantity.

## Common questions

### Why is my work item missing?

Only items covered by an approved shop drawing appear. Also check that the site is open.

### Can I send a request without a photo?

No. A photo is required.

### Can a grade be changed?

Not by editing. Use the dispute steps, a correction for grade C, or a reinspection for grade D.
`,
  "site-quality": `
## Non-conformance reports in detail

A report comes from two places. A grade D inspection opens one by itself. The resident engineer can also raise one by hand for something seen on site that did not come from an inspection. The appointed consultant can also start one from a pin on a shared drawing.

### Raising a report by hand

| Field | Needed | Notes |
| Discipline | Yes | Architectural, structural, mechanical, electrical or plumbing. |
| Severity | Yes | Your own wording, up to 32 characters. |
| Location | Yes | Up to 255 characters. |
| Corrective action deadline | Yes | The date the work must be put right. |
| Description | Yes | What is wrong. |
| Required corrective action | Yes | What must be done. |
| Observation evidence | Yes | At least one photo or document, up to 20 MB each. |

Press **Raise NCR**. The report is open until a consultant decision closes it.

### Answering and closing

1. The contractor site manager writes the action taken and the completion time, attaches completion evidence and presses **Submit response**.
2. The supervision site engineer of the discipline reads it and writes a review reason.
3. To keep it open, the engineer chooses to give further instructions, writes them and records the decision.
4. To close, the engineer chooses **Close NCR**, adds closure evidence and presses **Record Consultant decision**.

> A contractor answer never closes a report by itself, and closing it does not approve any payable quantity.

### Moving the deadline

The owner company administrator, chief executive or project manager, or the resident engineer, can choose **Change corrective deadline**, give the new date and a reason, and press **Record deadline change**. The original date stays visible and no penalty is applied.

The list shows Open and Closed reports. Use the load more button for older ones. If a message says you may not raise or decide, your role is not the one for that step.

## Questions (RFI) in detail

Only the contractor site engineer asks. Open **Site**, create a record and choose **Question (RFI)**.

| Field | Needed | Notes |
| Related drawing | Yes | An approved drawing. |
| Subject | Yes | Up to 255 characters. |
| Question | Yes | Up to 10000 characters. |
| Supporting file | No | Up to 20 MB. |

Press **Submit RFI**. It then passes through these states.

| State | What happens | Who acts next |
| Waiting to be routed | Sent, not yet assigned. | Consultant document controller |
| Routed for review | Assigned to a supervision engineer or the resident engineer. | Design discipline engineer of the drawing |
| Answered | A formal answer is issued. | Contractor |

The document controller picks a person under **Assign to** and presses **Route question**, and the person is notified. The design engineer opens the review queue, writes the formal answer, may attach a file, says whether the answer changes completed work and needs a new inspection, and presses **Issue answer**. If it does, the contractor presses **Request reinspection**.

### Asking from a drawing pin

On a drawing viewer, once marks are shared, the contractor can use **Raise RFI from this pin**. The Site form opens already filled with the drawing, page, pin and a picture. Finish within 30 minutes. The question and its answer then live in the question queue, not as a reply on the pin itself.

## Concrete poured against planned

This page is calculated for you from pour permits, casting reports and inspections. You do not type pour figures into it. It lists the bill lines measured in cubic metres that concern concrete.

- Tiles show poured volume, contract quantity, pours over permit, pours without a permit and pours without a bill line.
- The table shows asked for, permitted, poured, accepted, percentage used and left.
- Rows are flagged **Over permit** or **No permit**.
- A tolerance from 0 to 100 percent can be saved by the consultant site engineer or resident engineer. It only marks lines and stops nothing.
- **Print / save PDF** prints it on the letterhead.

Cube test results are recorded in the site forms, namely the concrete cube test report and the test cube delivery note. See [daily work](site-daily-work).

## Inspection and test plan

The plan says what must be checked, on which work and how often, and compares it with what was recorded. The consultant site engineer or resident engineer writes it. The owner, the awarded contractor and the appointed consultant read it. It only informs and never blocks a step.

1. Press **Start the plan**, or **Start a new version** when a plan exists.
2. Press **Add line** for each check.
3. Press **Save draft**. Only the consultant sees a draft.
4. Press **Issue this version** and confirm. The old version is kept and marked superseded.

Each line holds the discipline, the scope (one bill line, a code prefix or a whole discipline), the activity, whether it is checked by an inspection request or a site form, the frequency (once, every pour, every so many cubic metres or every so many days), the point type, who is responsible, the specification reference, the acceptance criteria and an optional number of days after which it is overdue. A plan can have up to 300 lines.

The progress table shows needed, done, waiting and status. The status can be done, missing, overdue or no work yet. If issuing fails, add at least one line and complete the activity and scope on every line. If it says the plan changed or a draft already exists, reload the page.

## Risk register

Anyone on the contract can press **Raise a risk**. It can be changed by the person who raised it, the risk owner, the owner's project manager or chief executive, or the resident engineer. Only the owner's project manager or chief executive, or the resident engineer, can close or reopen it.

| Field | Needed | Notes |
| Risk title | Yes | Up to 200 characters. |
| Description | No | Up to 4000 characters. |
| Category | Yes | Such as design, safety, quality, schedule or cost. |
| Discipline | No | The trade concerned. |
| Likelihood and impact | Yes | Each from 1 to 5. |
| Risk owner | No | Who watches it. |
| Response | No | Avoid, reduce, transfer or accept. |
| Actions | No | Up to 4000 characters. |
| Review by | No | A date to look again. |
| Status | Yes | Open, watching or closed. |

The score is likelihood times impact. From 1 to 4 is low, 5 to 9 medium, 10 to 16 high and 20 to 25 extreme. Each risk has a number such as RSK-001. A heat map shows open and watched risks. Press **Show closed** to see closed ones, and **Change** to edit. A risk past its review date shows that review is due.

## Change requests

A change request is a site form. The contractor opens it and the consultant answers **Proceed to VO**, **More information** or **Rejected**. On proceed, the contractor can press **Open a variation order proposal**, which opens a proposal with the details filled in.

The reasons are owner request, design change, site condition, error or omission, authority requirement and other. A variation order then moves from proposed to scope approved by the consultant and value approved by the owner, or rejected. See [changes and completion](changes-completion).

## Quality reports

### Monthly quality report

Choose a month and press **Show**. You see inspection requests, the share passed first time, non-conformance reports open at month end, concrete poured and test plan checks met. A notice arrives on the first day of each month. Times follow the project time. Use **Print / save PDF**.

### Site quality and consultant response time

The owner sees a panel on the Site page. Pick dates up to 367 days apart and press **Load report**. You can save an alert rule naming which severity words count as critical and how many open critical reports raise an alert. Alerts also cover grade D results and overdue work above ten percent.

### Daily or weekly site report

Open the Site report, choose from and to dates, or use today or the last 7 days, press **Build report**, then **Print report**.

## Whose turn is it

When something seems stuck, find the record and look up who has to act next.

| Waiting record | Who acts next |
| Open NCR with no answer | Contractor site manager |
| Open NCR with an answer | Supervision site engineer of the discipline |
| Question waiting to be routed | Consultant document controller |
| Routed question | Design discipline engineer of the drawing |
| Draft inspection and test plan | Consultant site engineer or resident engineer |
| Change request waiting for reply | Consultant side of the site forms |

The Site command center counts open reports and unanswered questions, so check it at the start of the day.

## A worked example

During a walk the resident engineer sees honeycombing on a column. He raises a report, chooses structural, writes "major", the grid position, a deadline one week away, the description and the repair needed, and attaches a photo. The contractor site manager repairs it, writes the action, adds the completion time and photo and submits. The structural supervision engineer checks it, adds closure evidence and closes the report.

## Common questions

### Why is my report still open after I answered?

Your answer only asks the consultant to check. It closes only with a consultant decision.

### Why can I not see the concrete figures I expected?

The page reads pour permits, casting reports and inspections. If those are missing or not linked to a bill line, the figures are not counted against that line.

### Does a closed risk disappear?

No. Press Show closed to see it, with its history.
`,
  "site-daily-work": `
## The daily report in detail

The contractor site engineer fills, issues and corrects the daily report. Open **Site**, create a site record and choose **Daily report**. Once issued it can be opened by the contractor site manager, the consultant site team and the owner.

| Field | Needed | Notes |
| Report date | Yes | The working day. |
| Weather | Yes | Write it, or use the paper form choice. |
| Labour count | Yes | People on site. |
| Equipment | No | One item per line. |
| Completed activities | No | One per line. |
| Ongoing activities | No | One per line. |
| Issues and delays | No | One per line. |
| Photograph | No | JPEG, PNG or WebP, up to 20 MB. |
| Voice notes | No | Up to 3, each up to 2 minutes. |

The paper form part adds a weather choice (very good, good, moderate, rainy or not workable), temperature, humidity and notes, and tables you extend with **Add row**, up to 40 rows each.

- Work in progress: activity, location, working hours, quantity done, unit, crews and a rate library item.
- Materials delivered to store: material, quantity and notes.
- Site management: position and number.
- Workers on site: trade, number and notes.
- Equipment on site.

### Drafts, issuing and correcting

Saved drafts are listed under **Your saved drafts**, and **Reopen draft** continues one. Press **Issue daily report**. If something is missing the page names it. An issued report is kept as it was and cannot be overwritten. To correct it, find it under the reports issued in this session, write a **Correction reason**, optionally add a photo and press **Revise issued report**. This adds a linked new version. **Print / save as PDF** gives the work follow-up report.

### Talk through the day

When the AI helper is on, use **Talk through the day**. Press **Tap to talk**, tell it about weather, people and trades, equipment, work done, work going on, problems and delays, then press again. Press **Fill in the report**, check each line and change what is wrong. A site photo added here becomes the report photo. If speaking is not available, type instead. If your company has used its drafts, fill the form yourself. The assistant can be wrong, so check before issuing.

The daily report also works without signal and is sent when signal returns. See [inspections](site-inspections) for how waiting items behave.

## Meeting minutes

The resident engineer issues meeting minutes from **Meeting minutes** on the Site page. You give a meeting type, date and agenda. Attendees, action owners and attached files are entered as exact account and file identifiers, one per line. Each action is written as title, owner identifier and due date separated by upright bars. Issued minutes cannot be changed; a linked follow-up is issued instead. Only the person assigned to an action can record it as completed, with evidence.

## Site forms

Open **Site forms** and press **Choose a form**. The list is split into contractor forms and consultant forms. The contractor side is the site engineer or site manager, and the consultant side is the supervision site engineer or resident engineer. The owner, the awarded contractor and the appointed consultant can read them.

1. Choose the form and fill in your part.
2. Press **Save draft** to continue later. Only you can see and edit your draft.
3. Press **Submit**. The form gets the next number for that kind on the contract, and your part is locked.
4. The other side opens it, completes its part and presses **Send reply**.
5. For some forms the person who opened it then presses **Close the form**.

| Status | Meaning |
| Draft | Not yet submitted. |
| Waiting for reply | The other side has to answer. |
| Submitted | Done, for forms that need no reply. |
| Answered | The reply is in. |
| Closed | Finished. |

The list can be filtered by form type, or by forms waiting for your reply. Short text fields take up to 300 characters and long ones up to 4000. If required fields are empty the page lists them. A signature line shows that it was signed in the system, with the name. If your role cannot do a step, the page says so.

### Contractor forms the consultant answers

- Material submittal, transmittal, and request to work outside normal hours.
- Pour permit, material delivery inspection, and excavation permit.
- Pre-concrete and post-concrete inspection reports, electromechanical clearance before casting, and plastering inspection.
- Finished work inspection, completed activity report, and casting report.
- Concrete and mortar cube results, sieve analysis and compaction test.
- Coring request, handover between contractors, ceiling closure record.
- Pressure, duct leakage and airflow test reports.
- Change request.

### Contractor forms with no reply

- Notice of commencement of installation.
- Test cube delivery note.
- Daily work programme.

### Consultant forms

- Inspection daily report and off-site inspection report, with no reply.
- Site instruction, answered by the contractor.
- Field memorandum and advice of defects, answered by the contractor and closed by the consultant.

### Which form do I need

| You want to | Form to choose |
| Ask approval for a material | Material submittal form |
| Work outside normal hours | Contractor request to work outside normal working hours |
| Cast concrete | Pour permit request |
| Record what was cast | Casting report for in-situ concrete |
| Start digging | Excavation permit request |
| Have delivered material checked | Material delivery inspection report |
| Give an order on site, as consultant | Site instruction |
| Report a defect, as consultant | Advice of defects |
| Ask for a change | Change request |

Each kind of form keeps its own numbering on the contract, so quote both the kind and the number when you talk about one.

## Records to print

**Records to print** gathers the logs and single records you can put on paper: inspection requests, shop drawing submittals, questions, non-conformance reports, change orders and meeting minutes. Press **Print the log** for the whole list or **Print** beside one item. In the print window choose "Save as PDF" and A4. A draft site form prints marked as a draft, not submitted.

## Staff tasks

The contractor site manager or the resident engineer gives tasks to people in their own company only. Each manager sees all their company's tasks, a team member sees only their own, and the other company and the owner see none.

1. Press **Give a task** and choose the person.
2. Write the task. Notes, a due date, a linked inspection, non-conformance or question, and a file are optional.
3. Press **Give task**.

| Action | Who | Notes |
| Mark done, with an optional short result | The person given the task | Press **Save as done**. |
| Reopen | A manager or that person | Brings it back to open. |
| Cancel task | A manager | It is kept as cancelled. |
| Change due date | A manager | Press **Save date**. |
| Add file | Either side | At most five files on each side. |

Files can be PDF, picture, Word, Excel or text up to 20 MB. Filter by open, done, cancelled or all. A task past its date is marked late, and the person's history shows each change. If it says someone changed the task, the list is already refreshed, so try again. A task also appears first on the person's Home.

## Change log

The change log is a single list of change requests raised on site and the variation orders on the contract. It is not a history of edits to other records. From it you can start a **New change request** and use **Print / save PDF**. Variation orders are numbered in the order of the register, such as VO-001.

## Contract chat

Open **Team chat**. The members are the people who can open the contract. Their access ends at once if their role or appointment ends, and their older messages stay.

- Write and press **Send**, or Ctrl and Enter. A message is at most 4000 characters.
- **Link a record** attaches a shop drawing, inspection request, question or payment claim of this contract.
- **Load older messages** shows earlier talk.
- No one can edit or delete a message, and messages are not removed by themselves.
- A message is never an approval. Decisions belong in the formal records.

If it says the record is not part of this contract, pick a record from the same contract. If it asks you to reload or sign in again, do so and send again.

## A worked example

At 16:00 the site engineer opens the daily report, taps to talk and says it was sunny, 32 degrees, 45 workers, two mixers, level 3 slab steel finished and concrete two hours late. The draft fills in. The engineer corrects the worker count, adds a photo and issues it. A pour is planned tomorrow, so he also opens a pour permit, submits it and waits for the supervision engineer's reply.

## Common questions

### Can I change a form after submitting it?

No. Your part is locked when you submit. Fill a new form if something is wrong.

### Why can I not see a colleague's draft?

A draft is visible only to the person who started it.
`,
  "stores-equipment": `
## Who sees and does what in the stores

Stores belong to one contractor company and show quantities only, never prices. Open **Company**, then **Site stores**. The company administrator, the main store keeper and the contractor director, site manager, site engineer and storekeeper on a contract can see the stores that concern them.

| Action | Who |
| Open, rename or close a store | Company administrator |
| Add or change materials | Company administrator or any storekeeper |
| Receive, give out, take leftovers back, send to another store, count, undo a delivery | Storekeeper of that store |
| Ask for material | Site engineer or site manager |
| Confirm that material arrived | Site manager, or the site engineer when allowed |
| Record waste | Storekeeper; the site engineer or site manager for what broke at the work |
| Settle a difference, approve a count or waste | Site manager; the contractor director for the main store, for the site manager's own records and above the company's limit |
| Set the limit for losses | Company administrator |
| Set planned quantities | Site manager or contractor director |

If the page says your role does not include the stores, ask your company administrator for the storekeeper role or a site role.

## Opening a store

Press **Open a store**. Choose the place: the company's main store, or a site with a signed contract. There is one store for each place. Type the store name (up to 120 characters) and optionally where it is (up to 200), then save. To rename or close use **Rename or close**. A store closes only when it is empty and nothing is waiting. A store without a storekeeper shows a warning with a link to give someone that role.

## Materials

Press **Add a material**. Give a name in English or Arabic, at least one, and a unit such as bag, cubic metre, kilogram, ton or piece (up to 20 characters). A name already in your list is refused. The unit cannot change once the material was used. A material still holding stock cannot be set to not used.

The overview shows what you have of each material in each store. A store page shows what it holds, deliveries, material given out, plans and the history of each material.

## Counting

**First count of a material** is for the first day, before the first delivery of that material. Choose the material, type what you counted and save.

After that, press **Count the store**. The app hides its own quantities from the storekeeper until the count is sent. Write what you see beside each material and press **Send the count**. A material left empty stays as it is and is listed as not counted.

- If everything matches, the count closes by itself.
- If something is different, the app shows both figures and the storekeeper writes why.
- Somebody else then approves it or asks for a new count. Nobody approves their own count. The balance changes only after approval.

A balance that went below zero is put right the same way.

### The limit for losses

On the overview the company administrator can press **Set the limit**, a percentage of what the app expected. Up to it the site manager is enough. Above it the contractor director approves too. While no limit is set, the contractor director approves every loss, waste and difference after the site manager. Losses of the same material in the same store within 30 days are added together.

## Leftovers from the work

Press **Return leftovers** when good material comes back. Choose the material with its bill item and write the quantity. It goes back into the store and comes off that bill item. You cannot return more than is still at the work.

## Moving material between stores

Press **Send to another store**. Any open store of your company can be chosen: the main store, or a site store on any project. The quantity leaves your balance and is on the road until the other storekeeper presses **Count what arrived**.

If a different quantity arrives, the site manager presses **Settle the difference** and says what happened: it was lost on the road, the sending store counted wrong, or the receiving store counted wrong. Each answer says which balance it changes. Until the material is counted, the sender or the site manager can undo the move.

## Waste

Press **Record waste**, choose where it broke, write what happened and add a photo.

- **In the store**: it comes off the balance once it is approved.
- **At the work**: the balance does not change, because the material already left the store. It explains why a bill item used more.

Waste cannot be approved without its photo, and nobody approves their own record.

## Receiving a delivery

Press **Receive a delivery**. Quantities can have up to three decimals.

| Field | Needed | Notes |
| Material | Yes | You can add a new one from here. |
| Delivery note number | No | Up to 60 characters. |
| Supplier | No | Up to 160 characters. |
| On the delivery note | Yes | Above zero. |
| Counted on the truck | Yes | What you counted. |
| Refused | No | Not more than counted. |
| Why it was refused | With a refusal | Up to 300 characters. |
| Photo of the delivery note | No | Photo or PDF, up to 10 MB. |

Only counted minus refused is taken in. The form warns when the count is fewer or more than the note. On a site store you can also tick one of two options.

- **The consultant must inspect it first**: it stays on hold and cannot be given out until accepted.
- **It goes straight to the work**: it is received and given out in one step, with the bill item and work area.

Press save. If the delivery saved but the photo did not, add the photo from the delivery below.

### Inspection before use

1. The site engineer or site manager presses **Prepare the inspection request**. A material delivery inspection form is filled with the material, quantity, delivery note and store.
2. Check it, then submit the form to the consultant.
3. The consultant answers.
4. The storekeeper presses **Put it in the store** if accepted, or **Close it as refused**.

A delivery can be on hold, in the store, straight to the work, refused or undone. **Undo this entry** needs a reason and takes the quantity out again; both entries stay in the history. It is refused if the store no longer holds enough, or if the site already confirmed a straight-to-work delivery.

## Asking for and giving out material

The site engineer or site manager presses **Ask for material**, chooses the material, the bill item, optionally the work area (up to 160 characters) and quantity, then **Send the request**. The storekeeper is told. The storekeeper presses **Hand over**, can change the quantity, and saves. If nobody asked in the app, the storekeeper uses **Give out material**.

The store cannot give out more than it holds. When a planned quantity would be passed, you must write a reason and the site manager is told. It does not stop you.

| State | Meaning | Who can act |
| Asked for | Waiting for the store. | Storekeeper hands over; request can be cancelled. |
| Waiting for the site to confirm | Given, not yet acknowledged. | Site presses I received it or I did not receive it. |
| Received on site | Confirmed. | Only the site manager can undo. |
| The site did not receive it | Questioned, with what happened. | Storekeeper or site manager resolves it. |
| Cancelled or Undone | Closed. | No further steps. |

The person who handed material over can never confirm it. If a site engineer keeps the store, the site manager confirms. The request can be cancelled by the person who asked, the storekeeper or the site manager while it is still only asked. Before confirmation the storekeeper or site manager can undo a hand-over with a reason. If material went straight from the truck, the storekeeper undoes that delivery instead.

## Planned against given

On a site store the site manager or contractor director presses **Set a planned quantity** for a bill item and material. The rate library may suggest a figure, which you can use. Change or remove the plan at any time. The table shows planned and given for each item.

## Notices and working without signal

The bell tells the right person when a request waits, when a hand-over needs confirming, when the site says it did not arrive, when more than planned was given, when a delivery should be sent for inspection, when the consultant answered, when material is on the way to your store, and when a difference, a count or waste needs you. Each store card also shows how many items wait for you.

Receiving, giving out, asking, confirming, returning, sending, counting what arrived, recording waste and sending a count can be done without signal and are sent when it returns. Starting a count, settling, approving and planning need a connection. Items written without signal say when they were written.

| Message | What to do |
| Someone changed this first | The page shows the latest. Try again. |
| The store does not hold that much | Lower the quantity or receive stock first. |
| This is more than planned | Write a reason. |
| Someone already did this step | Read the new state. |
| Your role cannot do this step | Ask the right person. |
| Site forms are not open on this contract yet | Wait until the site is open. |

## The equipment list

Open **Company**, then **Equipment**. Everyone in the contractor company can read it. The equipment manager looks after it. While nobody has that role, the contractor director and the company administrator do. The page names who looks after it.

Search by name or code, and filter by all, cannot be sent, papers ending or off the list.

### Adding or changing a machine

| Field | Needed | Notes |
| Machine | Yes | Up to 120 characters. |
| Code or plate number | Yes | Up to 40, unique in your company. |
| Owned or rented | Yes | A rented machine may have a rental company and rent end date. |
| Status | Yes | Working, stopped or free. |
| Where it is now | Yes | Company yard or one of your running projects. |
| Place in more detail | No | Up to 160 characters. |
| Take it off the list | No | For a sold or returned machine. |

### Sending a machine to a project

Change the machine and pick the project under where it is now, then save. If a required paper has ended, the machine cannot be sent to any project until you add the renewed paper. Moving it away or taking it off the list stops sharing its papers with the previous resident engineer. A machine taken off the list keeps its papers and sends no warnings.

## Papers

Press **Add paper** on a machine. Kinds are machine licence, inspection certificate, insurance, operator's licence and other paper. Other needs a name, and an operator's licence needs the operator's name. Give the valid-until date, say whether the machine must have this paper, and choose a PDF or photo up to 10 MB. A machine holds at most 40 current papers.

- **Open** shows the file.
- **Renew** adds the new copy and keeps the old one under **Older copies**.
- **Change** corrects the details.
- **Remove this paper** asks you to confirm. After removal you cannot open it here again.

A card shows how many days are left, or how long ago a paper ended. A machine with an ended required paper shows that it cannot be sent to a project and names the paper.

## Sharing with the resident engineer

For a machine on a project, press **Share** on a paper so the resident engineer of that contract can see it. Insurance is never shared. After you renew a shared paper, the engineer still sees the older copy until you press **Share the new copy**. Press **Stop sharing** to take it back. The resident engineer opens **Machine papers** on the site menu and sees only the shared papers with the machine name and code.

## Warnings

The bell warns the person who looks after the list 30 days before a paper ends, 7 days before and on its last day. The site manager of the project is also told on the last day. If you turned on the daily email, you get a count of ending papers around 8 in the morning, with a link and without machine names.

| Message | What to do |
| Someone changed this first | Reload and try again. |
| Another machine already has this code | Use a different code. |
| A required paper has ended | Renew it, then move the machine. |
| The most papers it can hold | Remove an old one first. |
| File is larger than 10 MB | Choose a smaller file. |
| You can no longer change this list | Your role changed. Reload. |

## Purchasing

There is no purchasing module yet. Record what arrives as a delivery in the stores.

## A worked example

A truck brings 200 bags of cement with a note for 200. The storekeeper counts 196, finds 4 torn and enters counted 196 and refused 4 with the reason, then adds a photo of the note. 192 enter the store. The engineer asks for 40 bags for columns. The storekeeper hands them over and the engineer presses I received it. Because the plan for that item is already passed, the storekeeper had written why, and the site manager is notified.

## Common questions

### Can the owner or consultant see our stores?

No. Stores are for the contractor's own people only.

### Why can I not move a machine?

A paper marked as required has ended. Renew it first.

### How do I correct a wrong entry?

Use Undo this entry with a reason. Nothing is erased; both entries stay.
`,
};
