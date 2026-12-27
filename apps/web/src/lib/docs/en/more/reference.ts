export const MORE_REFERENCE_EN: Record<string, string> = {
  roles: `
## How a role works

A role has three parts: **what** you may do, **where** you may do it and **until when**. What a role allows is fixed; the administrator only picks the person, the role, the place and the end date.

| Level | Covers |
| Whole company | Every project, tender and contract of the company, now and later. |
| Project | One project. |
| Tender | One tender. |
| Contract | One contract. |

Not every role can be given at every level. Below, "Given on" says where each one can go. A role is not enough by itself: design and supervision work also need the company's appointment, and the record must be in the right state.

## Owner company roles

| Role | Given on | What the person can do |
| Chief Executive (CEO) | Whole company, project, tender, contract | Create projects. Change project settings. Approve or reject drawing revisions. Freeze or unfreeze a discipline. Approve the tender award. Sign the contract. Approve variation values and payment claims. Countersign completion. Change NCR deadlines. |
| Project Manager | Whole company, project, contract | Create projects and change settings. Appoint the design and supervising consultants. Sign the site handover. Read the programme, daily reports, meetings and NCRs. Decide quantity disputes. Report and close defects. |
| Procurement Manager | Project, tender, contract | Publish tenders and addenda. Ask bidders for clarification. Set up evaluation and opening. Create and edit the contract draft. Set inspection response times. |
| Technical Reviewer | Project | Raise, dispute and close drawing comments. Record the technical sign-off. |
| Document Controller | Project | Receive transmittals and set the time allowed for review. |
| Finance | Project, contract | Approve payment claims. Record each payment instalment with evidence. Decide quantity disputes. |
| Tender Technical Evaluator | Tender | Review prequalification and score technical bids. |
| Tender Committee Chair | Whole company, tender | Attend the opening, open the bids, write the minutes and score bids. |
| Tender Committee Member | Whole company, tender | Check in at the opening, see the price lines, confirm the minutes and score bids. |
| Auditor | Project, tender, contract | Read and export the design record and contract. Changes nothing. |

There is also an **Owner Administrator**, which is set up with the company and cannot be given on the Role access page. It can set inspection response times, change NCR deadlines, read NCRs and confirm outage periods on contracts.

Only the CEO approves the award, and only Finance records instalments. Either the CEO or Finance may approve a payment claim.

## Consultant roles for design

| Role | Given on | What the person can do |
| Consultant Project Director | Project | Name discipline leads. Submit and approve the concept. Record and close design dependencies. Freeze a discipline. |
| Consultant Discipline Engineer | Project | Register drawings, upload revisions, submit, answer comments, read and answer RFIs. |
| Consultant Document Controller | Project, contract | Issue transmittals. On a contract, pass RFIs to the right person. |
| Design Project Director | Project, tender | Read the design. On a tender, answer bidder questions and score the technical part. |
| Lead Architect | Project | Read the design workspace and project. |
| Design Discipline Engineer | Project | Read the design workspace and project. |
| Design Document Controller | Project | Read the design workspace and project. |

Note the two families with similar names. To upload drawings, give **Consultant Discipline Engineer**. To answer bidders' questions, give **Design Project Director**.

## Consultant roles for site supervision

These are given on a contract, once the company is appointed to supervise it and the contract is Active.

| Role | What the person can do |
| Resident Engineer | Record and sign the handover. Send inspection requests to engineers and review disputed results. Raise, close and re-date NCRs. Issue meeting minutes. Review the programme. Certify claims. Propose and approve the scope of variations. Issue the completion certificate. |
| Supervision Site Engineer | Take inspections and grade them A to D, review shop drawings, close and read NCRs, read RFIs, review changes of the contractor's site team. |
| Planning Engineer | Read and review the programme. |
| Quantity Surveyor | Measure and certify payment claims. |

A Supervision Site Engineer receives inspections only in the disciplines ticked on the role: Architectural, Structural, Mechanical, Electrical, Plumbing.

## Contractor roles

| Role | Given on | What the person can do |
| Contractor Director | Tender, contract | Accept or decline the Letter of Award. Sign the contract. Confirm money received. |
| Contracts Manager | Tender | Register the company, send prequalification, ask questions, read documents and status. |
| Estimator | Tender | Acknowledge addenda, price and submit the sealed bid, ask questions. |
| Site Manager | Contract | Submit the programme and weekly progress. Sign the handover. Answer NCRs. Report and correct defects. Propose variations. Raise and escalate quantity disputes. Request site team changes. Hand out tasks. |
| Contractor Site Engineer | Contract | Inspection requests, RFIs, shop drawings, daily reports and payment claims. |
| Storekeeper | Whole company, contract | Keep the store only. Never sees the contract or its prices. |
| Equipment Manager | Whole company | Look after the company's machines and their papers. |

A Contractor Director or a company administrator can also register the company for a tender when there is no Contracts Manager yet; the person then receives the Contracts Manager role on that tender.

## HR Officer

Any customer company can have one, given for the whole company. The HR Officer manages the company's own people and their papers.

## Company marks

**Company administrator** and **Billing administrator** are not project roles. They are ticked when a person is invited. See [Setting up your company](company-setup).

## Choosing quickly

| The person needs to | Give |
| Start new projects | CEO or Project Manager, whole company |
| Approve drawings | CEO, on the project |
| Receive drawings | Document Controller, on the project |
| Comment on drawings for the owner | Technical Reviewer, on the project |
| Run a tender | Procurement Manager, on the project or tender |
| Grade inspections | Supervision Site Engineer, on the contract |
| Send a bid | Estimator, on the tender |
| Write the daily report | Contractor Site Engineer, on the contract |

## Common questions

### A role is not in the list

The list only offers roles for your company type. Supervision roles also need a current appointment.

### Does a whole-company role cover new work?

Yes. When it ends, the access that came from it ends too.

### Can a role be changed?

You can shorten or remove it. To give more, give another role.

## What no role can do

- See another company's private records, such as its rate library or price build-ups.
- Read a sealed bid before the opening.
- Edit an issued document. A correction is a new version.
- Give a role to yourself, even as company administrator.
- Let a chat message or a link count as an approval.

## Worked examples

### A small consultant office

One engineer leads structure and also sends the drawings. Give the person **Consultant Discipline Engineer** and **Consultant Document Controller** on the same project, then have the project director name the engineer lead of Structural.

### A contractor bidding for the first time

Give one person **Contracts Manager** and one **Estimator** on the tender. Give the director **Contractor Director** on the tender so the Letter of Award can be answered. When the contract exists, give the director the role again on the contract so it can be signed.

### A site team on a new contract

Give a **Site Manager** and as many **Contractor Site Engineer** roles as needed on the contract, and a **Storekeeper** if you keep a store. A role on the tender does not carry over to the contract.
`,

  "records-privacy": `
## The visibility matrix

This table says which company normally sees each thing. Inside a company, each person still needs a role that includes it.

| Information | Owner | Consultant | Contractor |
| Project budget | Yes | No | No |
| Drawings and design comments | Yes | Yes | Shared construction drawings only |
| Tender documents | Yes | Only if given a tender role | Invited or registered bidders |
| Another bidder's registration, questions or prices | Tender team, after the rules allow | No | Never |
| Sealed bid prices | Only after the opening | No | Own bid only |
| Contract and priced bill | Yes | Supervision roles | Own contract |
| Inspections, RFIs, NCRs | Yes, by role | By role and discipline | Own contract |
| Payments | By role | Quantity Surveyor and Resident Engineer for claims | Own contract |
| Company rate library and price build-ups | Own only | Own only | Own only |
| Site stores | No | No | Own only |

"No" also means the link is normally not shown at all. If a figure reads **Not shared with you**, your role does not read it.

## Why bids are sealed

A bidder's prices are locked when submitted. Nobody can open them before the opening time, after the bid deadline, with enough committee members checked in. Storekeepers and other companies never see them. Each company also prices from its own library, which no other company can read.

## The activity log

Open **Records**, then **Activity log**. It lists who did what, when, for which company.

- People of the owner company see the actions of every company on the project, except other companies' tender actions. So the log never shows who registered or bid.
- Everyone else sees only their own company's actions.
- You can open it if you hold a role on the project.
- Filter by **Phase**: All, Project, Design, Tender, Contract, Site or Payments.
- **Load older** goes back, **Back to newest** returns.
- Times are shown in the project's time zone.

The log is read only. Nobody can edit or delete a line from this page. It records actions, not the contents of comments or prices.

## Documents and versions

- A file is never overwritten. A new upload becomes a new version and the older one stays.
- Each download is checked against your access at that moment.
- **Records**, then **Documents**, holds the tender source files (bill of quantities, conditions, specifications, penalty rules), managed by the owner's procurement manager. Choose the **Document type**, type the **Document title**, pick the **File** and press **Save exact version**.
- Excel files open for viewing inside the app. Some older spreadsheet types can only be downloaded.
- **Preview** shows a file on screen and **Download exact file** saves that version.

## Export

Where a list has **Download CSV**, anyone who can see the list may use it. This includes design lists and the activity log. The file contains only what you can see with the current filter, and the download itself is written in the activity log. If it fails, nothing is downloaded.

## Printing

- Use **Print or save as PDF**, then in the print window choose "Save as PDF" to keep a copy.
- Some prints are recorded first; if the record cannot be made, the print does not start.
- Site forms and reports carry the logo and contact lines from the company profile, laid out for the company of the person printing.
- Printed paper forms are bilingual, whatever language you use on screen.
- A signature picture on a printout shows who did a step. It does not replace the confirmation recorded in the system.

## How long things stay

| Item | What happens |
| Issued records and file versions | Kept. Corrections are new versions. |
| Team chat messages | Saved for good. |
| Records when a role ends | Kept, with the person's name. |
| Records when a subscription ends | Kept and readable. |
| Unfinished form drafts | On your device only, 7 days, cleared at sign-out. |
| AI question chat | On your device until Start over or sign-out. |
| AI prequalification summary | Not saved. |
| AI price review | Saved with the tender, every version. |

## Team chat

Each contract has one chat for the people who can open that contract. It never approves, signs, grades, certifies or settles anything. People who leave the contract can no longer read or post, but their earlier messages stay.

## Good habits

- Do not photograph people or documents that the record does not need.
- Do not paste prices or personal details into comments or chat.
- Give the smallest role that does the job, with an end date.
- Remove roles as soon as someone leaves.
- Sign out of shared devices.

## Examples of what each company sees

### On the same project page

The owner sees the budget and, with the right role, the payments. The consultant sees the project profile without the budget. The contractor sees only the part it works on: a tender it takes part in, or its contract, site and payments.

### In a tender

While bids are open, the owner's team cannot read prices and cannot learn anything from the activity log about who is bidding. Each bidder sees only its own registration, questions and bid. After the opening, the people in the opening see the results their role allows.

### On site

The consultant's supervision team and the contractor's site team work on the same inspection and NCR records. The owner's people read them according to role. A supervision engineer is limited to the disciplines on the role.

## What reaches your email

The system emails invitations, password reset links, sign-in codes when two-step is used, and the daily summary if you turned it on. The summary holds counts, titles and a link, never comment text, prices or bid details.

## Your signature and your name

Your name appears on the records you create or decide. Your signature picture prints only on the line of a step you did. You can replace or remove the picture from your account page; removing it does not undo any recorded step.

## Common questions

### Can the owner read the contractor's prices for materials?

No. The contractor's library, build-ups and stores belong to the contractor. The owner sees the prices the contractor put in its bid and contract.

### Can I delete something I wrote by mistake?

Issued records are not deleted. Correct it with a new version or explain it in the record. Unsent drafts can be discarded.

### Can a former employee still see our projects?

Not once the roles are removed. Remove them the day the person leaves.

### Does a link give access?

No. A link opens only if the person already has access.
`,

  "ai-helpers": `
## Before you start

AI helpers only draft. You read, correct and send. They never approve, award, sign or pay.

A helper is completely hidden in these cases.

- AI is not switched on for the system. No button or card appears anywhere.
- Your role does not include the job the helper fills in.
- The record it needs is not ready, for example the contract is not Active or the site is not handed over.

Each company has a monthly allowance. Screens show how many drafts or answers are left. When it is used up, fill in the forms yourself until the next month.

## Where to find them

- **Home**: the card **AI helpers** lists the helpers you can use and opens each one in place.
- The **Agent** button at the top of the page.
- The project's **AI assistant** page, with the tabs **Ask** and **Agent**.
- Inside the form or page the helper works on.

## Snap and speak

For an inspection request, an RFI or an NCR. Inspection requests and RFIs are for the contractor's site engineers; NCRs are for the Resident Engineer.

1. Open the form on the Site page and find **Snap and speak**.
2. Press **Tap to open the camera** and allow the camera.
3. Press and hold **Hold to snap and speak**, point at the work and say what you mean. Let go.
4. If speaking is not available, press **Snap photo** and type in the box. **Add photo** uses a picture you already have.
5. Wait while it fills in the form.
6. Read every line. Tap a line to change it, or use **Anything to correct?**.
7. Press the send button of that form. Nothing goes before that.

**Fill in by hand** leaves the helper and **Start again** clears it. Under **Worth checking before you send** it may point out something in the photo.

A good message names the place, the work and the time, for example "Level 3 slab, grid B4 to C6, rebar done, inspection tomorrow morning".

## Talk through the day

For the daily report, used by the contractor's site engineer.

1. Press **Tap to talk** and tell it the weather, people and trades, equipment, work done, work still going, problems and delays.
2. Press **Tap when done**.
3. Optionally **Add a site photo**.
4. Check each row under **Check and issue**. Add anything missing.
5. Issue the report yourself.

## The Agent

For people who fill site forms on a contract. It can prepare an inspection request, an RFI, an NCR or a daily report, but only the ones you may fill yourself.

1. Press **Agent**.
2. Choose the **Contract** if asked.
3. Write what you want, or add a photo, then press **Prepare**.
4. Read the **Plan**. For each step press **Confirm** or **Skip**.
5. The form is filled but not sent. Press **Open the form**, check it and send it.

**New request** starts over.

## Ask your project

For managers only: the owner's CEO and Project Manager, the Consultant Project Director, the Resident Engineer and the contractor's Site Manager.

1. Open the project's **AI assistant** page and the **Ask** tab.
2. Type a question of up to 500 characters, or press an example such as "What is late right now?".
3. Press **Ask**.
4. Read the answer, then press a source under it to open the record and confirm.

It covers NCRs, inspections, RFIs, meetings, daily reports, tasks and the programme, using only records you can open. It does not answer about money, and it changes nothing. The chat stays on your device until **Start over** or sign-out.

## Prequalification summary

For the owner's technical evaluator, on a tender's evaluation page. Press **Summarise with AI** beside a contractor. You get an **AI summary** with **Key facts** and **Missing or unclear**. It uses that contractor's answers only, compares nobody and gives no pass or fail. It is not saved. Check the answers themselves before deciding.

## Rate item suggestions

For contractor staff who may edit price build-ups, once the company library has items.

1. Open a build-up under **Price build-ups**.
2. Press **Suggest rate items with AI**.
3. For each line under **AI suggests**, press **Accept** or **Ignore**, or **Accept all**. Look out for the note that the unit differs.
4. Press Save. Nothing is kept before that.

Only descriptions and units are sent, never quantities, costs or rates.

## AI price review

For the committee chair, the owner's procurement manager and the owner's CEO, on the opening session page, only after the bids are opened. Committee members see it too if the owner company has switched that on in Role access.

1. Press **Write review**.
2. Read the lowest bid, the spread and the points under **To check before deciding**.
3. Filter the findings by **All**, **Check before deciding**, **Differences** or **Risks**.
4. **Write again** makes a new version; earlier versions stay. **Copy review** copies it.

It may name a better choice, marked **AI's pick**. It looks at prices only, not technical scores, can be wrong, decides nothing and is not part of the award report. The CEO awards.

## When a helper fails

| Message | What to do |
| The assistant did not answer. | Try again, or fill the form yourself. |
| The assistant could not help with this. | Reword, or fill it yourself. |
| Your company has used this month's AI answers. | Do it by hand until next month. |
| That photo could not be read. | Use a JPEG, PNG or WebP photo. |
| The camera could not be opened. | Allow it in the browser settings, or use **Add photo**. |
| The assistant is turned off. | Nothing to fix; work by hand. |

## Care with what you send

The text, photos and records needed for the job go to the AI provider. Do not photograph faces or private papers that the job does not need.

## Common questions

### I do not see the Agent button

Either AI is off, or you have no contract on which you fill site forms.

### I see Ask but not Agent, or the other way round

Ask is for managers. The Agent is for people who fill site forms. A tab shows only to those who may use it.

### Did the AI send anything by itself?

No. A form is sent only when you press its send button. Reading an answer changes nothing.

### It filled in the wrong drawing or grid

Say or type the correction, or tap the line and change it. Always compare with the drawing before sending.

### Can I write in Arabic?

Yes. Use the language you work in. Check names, numbers and units in the result.

## Good practice

- One photo, one problem. Take it close enough to see the defect and wide enough to show where it is.
- Say numbers clearly: level, grid, drawing number, quantity and date.
- Read the whole draft, not only the first lines.
- Do not copy an AI summary into a decision without reading the source.
`,

  troubleshooting: `
## How to read a refusal

First read the whole message. If a box says **Why you can't do this yet**, do what it lists. Then check three things: your role and where it applies, the state of the record, and whether someone else changed it while your page was open.

## Signing in

| Message | Cause | Fix |
| Check your email and password, then try again. | Not accepted. | Retype, or use Forgot your password. |
| Your session expired. Sign in again. | You were away too long. | Sign in and repeat the action. |
| Refresh the page to restore the secure session, then try again. | The page was open too long. | Reload, then redo it. |
| This reset link is not valid or has expired. Request a new one. | Old link. | Ask for a new link. |

## Any page

| Message | Cause | Fix |
| The record changed. Reload and review the latest version. | Someone else changed it. | Reload, check, then act. |
| Your current scoped access does not allow this action. | Role does not cover it. | Ask your administrator. |
| Your role does not allow this. | Same as above. | Ask who holds the right role. |
| This project is missing or is not available to your account. | No role on it. | Ask for one on that project. |
| This workspace could not load | A temporary fault. | Press Try again. |
| No connection. Try again when there is signal. | Phone offline. | Move to signal and retry. |
| This contract is not listed in your current project access. | No role on the contract. | Open a listed contract. |

## Design

| Message | Cause | Fix |
| Your current role or discipline assignment does not allow drawing registration. | Wrong role or discipline. | Ask for Consultant Discipline Engineer and check the lead. |
| The drawing could not be registered. Check the required fields and their maximum lengths. | A field is empty or too long. | Correct the fields. |
| The revision cannot be submitted. Check its evidence and project review requirements. | The file or a requirement is missing. | Attach the file and read the box. |
| Submission is not available to your current project access. | Your role cannot submit. | Ask the discipline engineer. |
| The latest submitted concept must be approved at its exact file version before an Architectural transmittal can be issued. | The project requires an approved concept. | Approve the concept first. |
| Waiting for the owner CEO's decision on the drawing page. | Freeze blocked. | The CEO decides. |
| Its latest revision was rejected. The designer uploads a corrected revision. | Freeze blocked. | Upload the correction. |
| approved drawings changed after the freeze | The freeze is out of date. | Freeze the discipline again. |
| The drawing could not be prepared for the viewer. You can still download the file. | Preview failed. | Download it. |

## Publishing and opening a tender

| Message | Fix |
| Not every design package is frozen yet. All of them must be frozen before a tender can go out. | Freeze all five disciplines. |
| Choose the Bill of Quantities file. | Add the BOQ file. |
| Choose at least one contract conditions file. | Add the conditions. |
| Choose at least one specifications file. | Add the specifications. |
| This document is no longer available in the project. Choose its current version. | Pick the current version. |
| The dates are not in order. Qualification, questions, bids and opening must all be in the future, one after the other. | Correct the four dates. |
| You asked for a bid bond but did not write its terms. Write the terms, or untick the bid bond. | Write them or untick. |
| The same file is chosen twice. Each file can be used only once in the package. | Remove the repeat. |
| Bidders can still send bids until {time}. The bids cannot be opened before then. | Wait for the deadline. |
| Not enough committee members have checked in yet. | More members check in. |
| The opening committee is not set up yet: its members, chair, opening time and how many must attend. | The procurement manager sets it up. |
| The system key that unlocks the sealed price files is not set up. Only the platform team can set it up. | Contact the platform team. |

In the messages above, "{time}" is replaced on screen by the real time.

## Bidding

| Message | Cause | Fix |
| Your prices were changed in another window. Reload to carry on. | Two windows open. | Keep one and reload. |
| The prices could not be sealed. Try again. | Sealing failed. | Press again before the deadline. |
| Someone else changed this sheet. Reload it to carry on. | A colleague edited the BOQ sheet. | Reload. |

## Contract and handover

| Message | Fix |
| The bill of quantities is empty. The priced lines must be added first. | Add the lines. |
| Some lines in the bill of quantities have no unit rate. Every line needs a price. | Price every line. |
| The commercial terms are not complete. The currency, payment period and completion date must all be set. | Fill the three. |
| The inspection response times for this contract are not set yet. | Procurement sets them. |
| The Resident Engineer must attach the handover evidence before anyone can sign. | The Resident Engineer attaches it. |
| Your account is not one of the three people named to sign this handover. | The named person signs. |
| Handover signatures are disabled until the contract is active. | Both parties sign the contract first. |

## Site

| Message | Fix |
| This inspection is not in your discipline or role. The Resident Engineer can send it to the right engineer. | Ask the Resident Engineer. |
| Only the Resident Engineer can send a request to an engineer. | Leave it to the Resident Engineer. |
| Only the contractor's Site Manager can answer this NCR. | The Site Manager replies. |
| Your role can't raise an NCR in this discipline. The Resident Engineer can raise it. | Tell the Resident Engineer. |
| This inspection is no longer available to claim. The queue has been refreshed. | Someone else took it. |

## Payments

| Message | Fix |
| Only quantities from inspections graded A or B can be claimed. Grade C needs correcting and inspecting again; Grade D needs its NCR closed first. | Get the work accepted first. |
| One of the quantities is more than what is accepted and not yet claimed. Lower it to the available amount. | Lower the quantity. |
| A claim can cover only one contract work item. Send a separate claim for each item. | Split the claim. |
| Enter a positive claim quantity for at least one accepted Site item. | Type a quantity. |
| Your company's subscription is not active, so claims can't be sent. Ask your company admin to renew it on the Billing page. | Renew the subscription. |
| Choose a non-empty PDF, JPEG, or PNG file up to 20 MiB. | Use a smaller or supported file. |
| This receipt changed or was already confirmed. Refresh the payment position. | Reload and check. |

## Company pages and reports

| Message | Fix |
| Only a company administrator can change the company profile. | Ask your administrator. |
| Only the owner's CEO or Project Manager can change the project profile. | Ask one of them. |
| Billing access required | Ask to be billing administrator. |
| This project does not exist or you do not have a role on it. | Ask for a role. |
| The file could not be made, so nothing was downloaded. Try again. | Try again. |
| The print could not be recorded, so it was not opened. Try again. | Try again. |
| The message was not sent. Try again. | Send it again. |
| Documents could not be loaded | The register is for the owner's procurement manager. |

## Before you ask for help

Write down the project, the page, the exact message, the time, and what you pressed. A screenshot helps. Do not include your password or a sign-in code.
`,
};
